# Production Runbook — FortiGate Syslog Analytics & Audit Dashboard

Panduan deployment dan operasi untuk server Linux produksi. Dokumen ini
berdasarkan `AGENTS.md` dan
`blueprint_arsitektur_dashboard_syslog_fortigate_go_clickhouse.md`. Prinsip:
sistem 100% passive (syslog UDP satu arah), tanpa REST API ke FortiGate.

## Daftar Isi

1. [Arsitektur & permukaan akses](#1-arsitektur--permukaan-akses)
2. [Prasyarat kernel Linux (UDP)](#2-prasyarat-kernel-linux-udp)
3. [Manajemen secret & TLS](#3-manajemen-secret--tls)
4. [Konfigurasi CLI keempat FortiGate](#4-konfigurasi-cli-keempat-fortigate)
5. [Deployment Compose](#5-deployment-compose)
6. [Database GeoIP (.mmdb)](#6-database-geoip-mmdb)
7. [Burn-in 1–2 minggu & capacity planning](#7-burn-in-12-minggu--capacity-planning)
8. [Backup & restore PostgreSQL](#8-backup--restore-postgresql)
9. [Troubleshooting](#9-troubleshooting)

## 1. Arsitektur & permukaan akses

```text
FortiGate x4 --UDP 5142--> fgt-ingestor --> ClickHouse (fgt_ingestor)
                                        \-> dim_devices (cache in-memory)
Browser --> reverse proxy TLS --> fgt-web (nginx) --> fgt-api --> ClickHouse (fgt_reader, readonly)
                                                            \-> PostgreSQL (fgt_app)
```

Port dan akun:

| Layanan | Port | Akses yang benar |
| :--- | :--- | :--- |
| syslog UDP | `5142/udp` | hanya 4 IP FortiGate (allowlist aplikasi) |
| fgt-web | `80:8080` di Compose | di belakang TLS reverse proxy; jangan paparkan polos ke publik |
| fgt-api | internal `8080` | hanya melalui fgt-web |
| metrics ingestor | `127.0.0.1:9100` | loopback saja (Prometheus lokal/proxy terbatas) |
| pprof ingestor | `127.0.0.1:6060` | loopback saja; tidak pernah melalui nginx |
| ClickHouse | `127.0.0.1:8123/9000` | loopback/admin jaringan tepercaya |
| PostgreSQL | internal `5432` | hanya jaringan Compose |

Guardrail `fgt_reader` (`deploy/clickhouse/users.d/roles.xml`, profil
`api_reader`): `readonly=1`, `max_execution_time=30`,
`max_memory_usage=2147483648` (2 GiB), `max_rows_to_read=50000000`,
`max_bytes_to_read=10737418240`. Verifikasi dengan akun `fgt_reader`:

```sql
SELECT name, value FROM system.settings
WHERE name IN ('readonly','max_execution_time','max_memory_usage','max_rows_to_read','max_bytes_to_read')
ORDER BY name;
```

## 2. Prasyarat kernel Linux (UDP)

File repo: `deploy/sysctl/99-syslog-udp.conf`

```ini
# Kernel Linux menggandakan nilai SO_RCVBUF yang diminta aplikasi dan membatasinya pada rmem_max.
# SetReadBuffer(32 MiB) di Go membutuhkan rmem_max >= 64 MiB.
net.core.rmem_max = 67108864
net.core.netdev_max_backlog = 65536
```

Pasang dan terapkan:

```bash
sudo cp deploy/sysctl/99-syslog-udp.conf /etc/sysctl.d/99-syslog-udp.conf
sudo sysctl --system
sysctl net.core.rmem_max net.core.netdev_max_backlog
```

`net.core.rmem_default` tidak perlu diubah karena aplikasi memanggil
`SetReadBuffer()` secara eksplisit. Pantau drop UDP kernel:

```bash
# Kolom ke-2 /proc/net/softnet_stat = paket ter-drop per CPU queue
cat /proc/net/softnet_stat
# Buffer UDP penuh (paling relevan untuk 5142)
nstat -az UdpRcvbufErrors UdpliteRcvbufErrors 2>/dev/null || nstat -az | grep -i rcvbuf
```

Bila `UdpRcvbufErrors` naik, periksa urutan berikut sebelum menaikkan buffer:
(1) ingestor hidup dan membaca, (2) tidak ada proses lain memegang `5142`,
(3) CPU parser tidak jenuh (`pprof` loopback), (4) baru naikkan
`UDP_READ_BUFFER_MB`/`rmem_max` secara terukur.

## 3. Manajemen secret & TLS

1. Salin contoh lalu isi nilai nyata. `.env` dan
   `deploy/clickhouse/users.d/roles.xml` ter-render **tidak pernah** di-commit.

```bash
cp .env.example .env
# edit: CH_ADMIN_PASSWORD, CH_INGESTOR_PASSWORD, CH_READER_PASSWORD,
#       PG_PASSWORD, JWT_SECRET (>= 32 karakter acak), ALLOWED_SOURCE_IPS (4 IP FortiGate)
make gen-ch-passwords
make up-db
make verify-ch
make verify-pg
```

2. `JWT_SECRET` wajib minimal 32 karakter; validasi aplikasi menolak yang
   lebih pendek. Gunakan generator rahasia OS (`openssl rand -hex 32`).
3. Rotasi password ClickHouse: ubah nilai di `.env`, jalankan
   `make gen-ch-passwords`, lalu restart service terkait
   (`docker compose up -d clickhouse fgt-ingestor fgt-api`) dan verifikasi
   `make verify-ch`. Rotasi `PG_PASSWORD` mengikuti pola sama untuk
   `postgres`/`fgt-api`; rotasi `JWT_SECRET` menginvalidasi token aktif.
4. TLS: letakkan reverse proxy TLS (mis. nginx/Caddy internal organisasi) di
   depan `fgt-web`. Aplikasi web meneruskan header
   `X-Forwarded-Proto`/`X-Forwarded-For`; pastikan proxy mengesetnya dan
   hanya proxy tersebut yang boleh mengisi header itu. Jangan publikasikan
   metrics/pprof/ClickHouse ke jaringan yang sama dengan publik.

## 4. Konfigurasi CLI keempat FortiGate

Jalankan di **keempat** perangkat (sesuaikan IP server Docker host):

```text
config log syslogd setting
    set status enable
    set server "<IP_DOCKER_HOST>"
    set mode udp
    set port 5142
    set format default
end

config log syslogd filter
    set severity information
end

config log setting
    set log-policy-name enable
    set resolve-ip disable
end

config system global
    set cli-audit-log enable
end

# Wajib di setiap interface LAN/User agar srcmac, mastersrcmac, srchwvendor, osname, devtype terisi:
config system interface
    edit "<NAMA_INTERFACE_LAN>"
        set device-identification enable
    next
end
```

Catatan akurasi yang bergantung pada konfigurasi ini:

- Tanpa `device-identification`, field MAC/vendor/OS kosong dan forensik
  endpoint kehilangan resolusi `IP <-> MAC <-> User`.
- Tanpa `cli-audit-log`, jejak perubahan konfigurasi (`0100044544`–`0100044548`)
  tidak akan menghasilkan diff *Before vs After*.
- Sinkronkan waktu FortiGate (NTP). Dashboard menyimpan `ts` perangkat dan
  `ingest_ts` server untuk mendeteksi clock skew/replay.

Verifikasi awal setelah CLI diterapkan:

```bash
# dari host Docker: received harus naik; allowlist drop hanya untuk IP tak dikenal
curl -fs http://127.0.0.1:9100/metrics | grep -E '^fgt_packets_(received|dropped)'
```

## 5. Deployment Compose

```bash
cp .env.example .env   # sekali, isi secret nyata
make gen-ch-passwords
docker compose up -d --build
docker compose ps
curl -fs http://127.0.0.1:8080/api/v1/healthz   # via fgt-web/proxy sesuai topologi
./scripts/verify-hardening.sh                    # termasuk live gzip pada gate final
```

Perilaku penting:

- `fgt-ingestor` memakai `network_mode: host` di Linux agar UDP `5142` bebas
  overhead docker-proxy. Override `docker-compose.dev.yml` **hanya** untuk
  macOS/dev.
- Seluruh image aplikasi ter-pin tag patch + digest OCI multi-arch
  (amd64+arm64); `verify-hardening.sh` menolak `:latest`, Alpine/musl, dan
  digest single-arch.
- `scripts/loadtest.sh` membangun ingestor host-process untuk bukti lokal;
  di server Linux gunakan CLI/FortiGate nyata untuk validasi throughput.

## 6. Database GeoIP (.mmdb)

- Path: `GEOIP_DB_PATH` (default `/data/geoip/GeoLite2-City.mmdb`, volume
  `geoip_data` read-only untuk `fgt-api`).
- Pembaruan berkala mengikuti lisensi penyedia yang Anda pilih
  (MaxMind GeoLite2 dengan akun/lisensi yang berlaku, atau DB-IP Lite):
  jalankan `geoipupdate` (atau unduhan terjadwal penyedia) ke lokasi volume,
  lalu restart `fgt-api` agar reader memuat file baru. Repository ini tidak
  menyediakan updater otomatis; jadwalkan di luar repo sesuai lisensi.
- Negara pada choropleth memakai peta statis FortiOS country → ISO 3166-1
  (termasuk `"Reserved"`/RFC1918); lookup `.mmdb` kota hanya untuk hasil
  Top-N IP publik di `fgt-api`, tidak saat ingest.
- Verifikasi Attack Map: setelah file terpasang dan API restart, buka modul
  keamanan/Attack Map dengan data UTM publik hasil injeksi/nyata; koordinat
  kota harus muncul untuk IP publik dan tetap kosong untuk IP privat.

## 7. Burn-in 1–2 minggu & capacity planning

Sebelum menetapkan disk/TTL final, ukur EPS riil dan bytes/baris dari keempat
FortiGate selama 1–2 minggu.

Rumus (blueprint §6):

```text
Storage = (EPS rata-rata × 86.400 × Bytes/Baris / Rasio Kompresi) × Hari Retensi
```

Ilustrasi 2.000 EPS:

- 172,8 juta baris/hari; ±800 B/baris mentah ≈ 138 GB/hari tak terkompresi.
- Terkompresi ≈ 10–15 GB/hari tanpa `raw_log`, atau 15–22 GB/hari dengan
  `raw_log` (rasio aktual terukur dari `system.parts`: bandingkan
  `data_uncompressed_bytes/data_compressed_bytes`).
- Retensi 30 hari `fgt_logs_raw` ≈ 300–650 GB; tambah 15–25% untuk
  Materialized Views/indeks dan headroom 40–50% untuk background merge.
  Target pemakaian disk maksimal **70%**.

Prosedur burn-in:

1. Jalankan dengan `STORE_RAW_LOG=true` (default `internal/config` dan
   Compose tidak men-set false) selama validasi parser/NTP/field selesai.
2. Catat harian: EPS rata-rata/puncak, `fgt_packets_received_total`,
   `queue_full`, `system.parts` per tabel, rasio kompresi, dan pertumbuhan
   `ch_data`.
3. Validasi anti double-count pada rollup bandwidth (CPS hanya dari
   `setup_rate_cps`; sesi selesai dengan `logid NOT IN ('0000000015','0000000020')`).
4. Bila hasil valid dan disk menjadi faktor pembatas, setel
   `STORE_RAW_LOG=false` lalu restart `fgt-ingestor`. Kolom `raw_log`
   dikosongkan pada baris baru (baris lama tetap apa adanya sampai TTL);
   seluruh pasangan key-value tetap tersimpan di kolom native + `extra`.
   Penghematan tipikal 40–55% disk `fgt_logs_raw`. Jangan ubah TTL/DDL
   hanya untuk menghemat ruang tanpa mengukur dampak forensiknya.

## 8. Backup & restore PostgreSQL

PostgreSQL menyimpan user/RBAC, alert rules, dan metadata bisnis
(Site/HA/ISP). Backup adalah `pg_dump` biasa sebagai user aplikasi di dalam
container:

```bash
# Backup (keluarkan dari .env hanya di shell operator, jangan cetak secret ke log)
set -a; . ./.env; set +a
docker exec -e PGPASSWORD="$PG_PASSWORD" fgt_postgres pg_dump -U fgt_app -d fgt_dashboard -Fc > backup-fgt_dashboard-$(date +%F).dump

# Restore ke database kosong (hentikan fgt-api lebih dulu)
docker exec -e PGPASSWORD="$PG_PASSWORD" fgt_postgres pg_restore -U fgt_app -d fgt_dashboard --clean --if-exists backup-fgt_dashboard-YYYY-MM-DD.dump
docker compose up -d fgt-api
```

Uji restore berkala ke database sementara. ClickHouse tidak dicadangkan
dengan cara ini; perlakukan sebagai data analitik yang dapat dibangun ulang
dari retensi masuk, kecuali kebutuhan audit yang mengharuskan backup volume
khusus oleh prosedur platform Anda.

### 9.0 Prasyarat bukti introspeksi load-test (`system.parts`)

`scripts/loadtest.sh` membaca `system.parts` untuk bukti jumlah parts dan
rasio kompresi. Akun aplikasi (`fgt_admin`, `fgt_ingestor`, `fgt_reader`)
sengaja **tidak** diberi grant `system.*` (least privilege), sehingga pada
deployment standar query tersebut ditolak. Script mencoba akun aplikasi
terlebih dahulu; bila ditolak, script menggunakan introspeksi lokal di dalam
container ClickHouse (akun `default` dengan kata sandi kosong pada konfigurasi
default image). Bila akun `default` Anda berpassword, langkah bukti parts
akan gagal secara eksplisit (script exit non-zero, bukan PASS palsu) — dalam
hal itu bacalah `system.parts` melalui prosedur administratif platform Anda
dan catat hasilnya terpisah. Jangan melonggarkan grant akun aplikasi hanya
untuk memuluskan script.

## 9. Troubleshooting

### 9.1 NTP clock skew / log replay

Gejala: halaman clock-skew menunjukkan drift besar, atau `ts` jauh dari
`ingest_ts`. Penyebab umum: jam FortiGate belum NTP-sinkron, atau log replay
sunyi-sunyi. Periksa agregat API clock-skew dan metrik
`fgt_clock_skew_seconds`; perbaiki NTP di FortiGate, lalu pastikan tidak ada
penerus log lama yang menyuntikkan ulang event.

### 9.2 Conserve Mode / device health

Gejala: CPU/RAM/disk tinggi atau conserve mode aktif dari
`fgt_device_health`. Pipeline tetap menerima event; masalahnya sumber
(log volume) atau kapasitas host. Periksa CPS riil
(`setup_rate_cps` dari perf-stat) — jangan menyimpulkan CPS dari
`count()` traffic. Bila host yang kehabisan memori, verifikasi limit
container dan `GOMEMLIMIT` (ingestor ±82% dari `mem_limit`).

### 9.3 `fgt_cfgattr_parse_errors_total` naik

Artinya parser `cfgattr` menemukan payload yang tidak dapat diurai
(quote/bracket tidak seimbang). Event tetap tersimpan dengan
`cfgattr_parse_ok=0` dan `cfgattr_raw` utuh untuk forensik; dashboard
menampilkan fallback mentah. Ambil beberapa `cfgattr_raw` contoh, uji parser
dengan kasus tersebut, dan jangan menonaktifkan metriknya.

### 9.4 ClickHouse menolak query (`max_memory_usage` / `max_rows_to_read` / timeout)

Guardrail `fgt_reader` sengaja menolak query berat agar ingestion tidak
terganggu (API memetakan error ini ke `422 clickhouse_limit` /
`504 clickhouse_timeout`). Persempit rentang waktu/filter, turunkan
`limit`, atau perbesar guardrail secara sadar di `roles.xml` ter-render lalu
restart ClickHouse. Lonjakan `Too many parts` diperiksa dari
`system.parts`; batch insert aplikasi sudah 10.000–50.000 baris/1–2 detik —
jangan turunkan menjadi insert per baris.

### 9.5 UDP drop / tidak ada data masuk

Urutan cek: listener `5142` benar-benar ingestor
(`lsof -nP -iUDP:5142`), IP pengirim ada di `ALLOWED_SOURCE_IPS`,
`fgt_packets_dropped_allowlist_total` tidak naik untuk IP FortiGate,
`UdpRcvbufErrors` kernel tidak naik, dan metrik `9100` terjangkau dari
loopback. Pada macOS dev, jangan menyimpulkan kegagalan produksi dari
forwarding UDP Docker Desktop.

### 9.6 Endpoint tracing kosong padahal IP ada di Top Talkers

MV `mv_ip_mac_user_history` (di `deploy/clickhouse/initdb/02_traffic_rollups.sql`)
sempat memilah hanya traffic yang memiliki `srcmac`/`mastersrcmac`/`user`.
Akibatnya endpoint tanpa identitas (mis. `device-identification` mati di
interface LAN) terlihat di Top Talkers/Scan tetapi tidak pernah masuk
Lacak Endpoint. Perbaikan: MV kini menerima semua traffic ber-`srcip` valid.

Setelah upgrade DDL, MV hanya memproses baris baru. Untuk mengisi ulang
history dari `fgt_logs_raw` yang masih dalam retensi (30 hari), jalankan
backfill berikut sebagai `fgt_admin` (aman dijalankan ulang; agregat
AggregatingMergeTree digabung saat merge):

```sql
INSERT INTO agg_ip_mac_user_history
SELECT toDate(ts), devid, vd, srcintf, srcip, mastersrcmac, srcmac,
       user, unauthuser, srcname, osname, devtype, hw_vendor,
       minState(toDateTime(ts)), maxState(toDateTime(ts)),
       sumState(toUInt64(logid NOT IN ('0000000015', '0000000020'))),
       sumState(eff_sentbyte + eff_rcvdbyte)
FROM fgt_logs_raw
WHERE type = 'traffic' AND srcip != toIPv4('0.0.0.0')
GROUP BY toDate(ts), devid, vd, srcintf, srcip, mastersrcmac, srcmac,
         user, unauthuser, srcname, osname, devtype, hw_vendor;
```

Catatan: backfill dapat menggandakan agregat untuk baris yang sudah masuk
melalui MV baru bila dijalankan setelah MV aktif pada rentang yang sama;
jalankan sekali segera setelah upgrade, atau kosongkan tabelnya lebih dulu
(`TRUNCATE TABLE agg_ip_mac_user_history`) bila ingin hasil bersih.

### 9.7 Restore PostgreSQL

Lihat [§8](#8-backup--restore-postgresql). Setelah restore, verifikasi login
admin, daftar Site/ISP, dan alert rules tetap utuh sebelum membuka kembali
akses pengguna.
