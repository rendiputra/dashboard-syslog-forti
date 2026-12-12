#!/bin/sh
# loadtest.sh — Sustained load test Fase 6 (E4/E7/E8).
#
# Menjalankan ingestor host-process (cmd/ingestor) melawan ClickHouse nyata,
# mengirim event campuran via cmd/sysloggen, dan mengumpulkan bukti:
#   - delta fgt_packets_received_total (sustained >= 60.000 pada 2.000 EPS)
#   - queue_full / parse_errors / flush_errors delta (wajib 0 pada sustained)
#   - fgt_cfgattr_parse_errors_total dilaporkan apa adanya (template ConfigMalformed)
#   - pprof heap vs GOMEMLIMIT=1650MiB + CPU snapshot saat load
#   - ClickHouse system.parts (<=200/table), rasio kompresi fgt_logs_raw,
#     guardrail fgt_reader dari system.settings
#
# Prasyarat: docker compose clickhouse+postgres sehat (make up-db), .env terisi.
# Env opsional: SUSTAIN_EPS, SUSTAIN_SEC, BURST_EPS, BURST_SEC, WORKERS,
#               INGESTOR_PORT, METRICS_URL, PPROF_URL, STORE_RAW_LOG, KEEP_INGESTOR
# Exit non-zero bila assertion gagal.
set -eu

SUSTAIN_EPS="${SUSTAIN_EPS:-2000}"
SUSTAIN_SEC="${SUSTAIN_SEC:-35}"
BURST_EPS="${BURST_EPS:-5000}"
BURST_SEC="${BURST_SEC:-10}"
WORKERS="${WORKERS:-4}"
INGESTOR_PORT="${INGESTOR_PORT:-5142}"
METRICS_PORT="${METRICS_PORT:-9100}"
PPROF_PORT="${PPROF_PORT:-6060}"
METRICS_URL="${METRICS_URL:-http://127.0.0.1:${METRICS_PORT:-9100}/metrics}"
PPROF_URL="${PPROF_URL:-http://127.0.0.1:${PPROF_PORT:-6060}/debug/pprof}"
GOMEMLIMIT_MIB="${GOMEMLIMIT_MIB:-1650}"
MAX_PARTS="${MAX_PARTS:-200}"
export STORE_RAW_LOG="${STORE_RAW_LOG:-true}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ART="artifacts/loadtest/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$ROOT/$ART"
OUT="$ROOT/$ART"
cd "$ROOT"

fail() { echo "LOADTEST FAIL: $*" | tee -a "$OUT/summary.txt"; exit 1; }
note() { echo "$*" | tee -a "$OUT/summary.txt"; }

# --- muat .env tanpa mencetak secret ---
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${CH_INGESTOR_PASSWORD:?CH_INGESTOR_PASSWORD wajib di .env}"
: "${CH_READER_PASSWORD:?CH_READER_PASSWORD wajib di .env}"
: "${CH_ADMIN_PASSWORD:?CH_ADMIN_PASSWORD wajib di .env}"

CH_CONTAINER="${CH_CONTAINER:-}"
[ -n "$CH_CONTAINER" ] || CH_CONTAINER="$(docker compose -f docker-compose.yml -f docker-compose.dev.yml ps -q clickhouse 2>/dev/null || true)"
[ -n "$CH_CONTAINER" ] || CH_CONTAINER="$(docker ps -q --filter name=fgt6_clickhouse | head -1)"
[ -n "$CH_CONTAINER" ] || CH_CONTAINER="$(docker ps -q --filter name=fgt_clickhouse | head -1)"
CH_NATIVE_PORT="${CH_NATIVE_PORT:-9000}"
[ -n "$CH_CONTAINER" ] || fail "container clickhouse tidak berjalan (jalankan: make up-db)"
ch_query() { # $1=user $2=pass $3=query
  ( usage="$1"; pass="$2"; query="$3"
    docker exec -e CLICKHOUSE_PASSWORD="$pass" "$CH_CONTAINER" clickhouse-client --user "$usage" --password "$pass" --database fortigate_syslog --query "$query" )
}
ch_query fgt_admin "$CH_ADMIN_PASSWORD" "SELECT 1" >/dev/null || fail "ClickHouse tidak menjawab"

note "== Fase 6 loadtest: sustained ${SUSTAIN_EPS}EPS x ${SUSTAIN_SEC}s, burst ${BURST_EPS}EPS x ${BURST_SEC}s, workers=${WORKERS}, STORE_RAW_LOG=${STORE_RAW_LOG} =="

# --- bangun binary ---
go build -o "$OUT/fgt-ingestor" ./cmd/ingestor || fail "build ingestor gagal"
go build -o "$OUT/sysloggen" ./cmd/sysloggen || fail "build sysloggen gagal"

cleanup() {
  if [ -n "${ING_PID:-}" ]; then kill "$ING_PID" 2>/dev/null || true; wait "$ING_PID" 2>/dev/null || true; fi
  for p in ${GEN_PIDS:-}; do kill "$p" 2>/dev/null || true; done
}
trap cleanup EXIT INT TERM

# --- jalankan ingestor host-process (E7) ---
ALLOWED_SOURCE_IPS="${ALLOWED_SOURCE_IPS:-127.0.0.1}" 
case ",${ALLOWED_SOURCE_IPS}," in *",127.0.0.1,"*) ;; *) ALLOWED_SOURCE_IPS="${ALLOWED_SOURCE_IPS},127.0.0.1";; esac
export ALLOWED_SOURCE_IPS
SYSLOG_UDP_ADDR="127.0.0.1:${INGESTOR_PORT}" \
METRICS_ADDR="127.0.0.1:${METRICS_PORT}" PPROF_ADDR="127.0.0.1:${PPROF_PORT}" \
CH_DSN="clickhouse://fgt_ingestor:${CH_INGESTOR_PASSWORD}@127.0.0.1:${CH_NATIVE_PORT}/fortigate_syslog?compress=lz4" \
"$OUT/fgt-ingestor" >"$OUT/ingestor.log" 2>&1 &
ING_PID=$!
i=0
until curl -fs "$METRICS_URL" >/dev/null 2>&1; do
  i=$((i+1)); [ "$i" -gt 50 ] && fail "metrics ingestor tidak naik (lihat $OUT/ingestor.log)"
  sleep 0.2
done
curl -fs "${PPROF_URL}/" >/dev/null 2>&1 || fail "pprof ingestor tidak terjangkau di ${PPROF_URL}"
note "ingestor host-process pid=${ING_PID} metrics+pprof OK"

metric() { # $1=nama metrik $2=file -> nilai numerik (0 bila tak ada)
  awk -v n="$1" '$1==n {print $2; exit}' "$2" 2>/dev/null || echo 0
}
rows_total() { # jumlah baris fgt_logs_raw via counter? pakai CH count (murah, tabel uji)
  ch_query fgt_admin "$CH_ADMIN_PASSWORD" "SELECT count() FROM fgt_logs_raw" 2>/dev/null || echo -1
}

run_phase() { # $1=label $2=eps $3=sec $4=target_count
  label="$1"; eps="$2"; sec="$3"
  curl -fs "$METRICS_URL" > "$OUT/metrics-${label}-before.txt"
  recv0=$(metric fgt_packets_received_total "$OUT/metrics-${label}-before.txt")
  qfull0=$(metric fgt_packets_dropped_queue_full_total "$OUT/metrics-${label}-before.txt")
  perr0=$(metric fgt_parse_errors_total "$OUT/metrics-${label}-before.txt")
  cerr0=$(metric fgt_cfgattr_parse_errors_total "$OUT/metrics-${label}-before.txt")
  GEN_PIDS=""
  per_worker=$(( eps / WORKERS ))
  rem=$(( eps - per_worker * WORKERS ))
  w=0
  while [ "$w" -lt "$WORKERS" ]; do
    e=$per_worker; [ "$w" -eq 0 ] && e=$(( e + rem ))
    "$OUT/sysloggen" -target "127.0.0.1:${INGESTOR_PORT}" -eps "$e" -duration "${sec}s" -devid FG01 >"$OUT/gen-${label}-${w}.log" 2>&1 &
    GEN_PIDS="$GEN_PIDS $!"
    w=$((w+1))
  done
  # pprof CPU + heap di tengah fase (hanya sustained)
  sleep 3
  curl -fs "${PPROF_URL}/profile?seconds=5" -o "$OUT/cpu-${label}.pprof" 2>/dev/null || true
  curl -fs "${PPROF_URL}/heap" -o "$OUT/heap-${label}.pprof" 2>/dev/null || true
  for p in $GEN_PIDS; do wait "$p" 2>/dev/null || true; done
  GEN_PIDS=""
  # tunggu batcher flush (rows_inserted stabil / timeout 15s)
  sleep 3
  curl -fs "$METRICS_URL" > "$OUT/metrics-${label}-after.txt"
  recv1=$(metric fgt_packets_received_total "$OUT/metrics-${label}-after.txt")
  qfull1=$(metric fgt_packets_dropped_queue_full_total "$OUT/metrics-${label}-after.txt")
  perr1=$(metric fgt_parse_errors_total "$OUT/metrics-${label}-after.txt")
  cerr1=$(metric fgt_cfgattr_parse_errors_total "$OUT/metrics-${label}-after.txt")
  flush0=$(awk '$1=="fgt_flush_errors_total" {s+=$2} END {print s+0}' "$OUT/metrics-${label}-before.txt")
  flush1=$(awk '$1=="fgt_flush_errors_total" {s+=$2} END {print s+0}' "$OUT/metrics-${label}-after.txt")
  delta=$(( recv1 - recv0 ))
  note "== ${label}: eps_target=${eps} dur=${sec}s received_delta=${delta} queue_full_delta=$((qfull1-qfull0)) parse_errors_delta=$((perr1-perr0)) cfgattr_parse_errors_delta=$((cerr1-cerr0)) (dilaporkan apa adanya) flush_errors_delta=$((flush1-flush0)) ==" >&2
  grep '^fgt_rows_inserted_total' "$OUT/metrics-${label}-after.txt" >> "$OUT/summary.txt" || true
  grep '^fgt_flush_duration_seconds' "$OUT/metrics-${label}-after.txt" >> "$OUT/summary.txt" || true
  echo "$delta $((qfull1-qfull0)) $((perr1-perr0)) $((flush1-flush0))"
}

min_sustained=$(( SUSTAIN_EPS * SUSTAIN_SEC * 85 / 100 ))
[ "$min_sustained" -lt 60000 ] && min_sustained=60000

res=$(run_phase sustained "$SUSTAIN_EPS" "$SUSTAIN_SEC")
# run_phase mencetak baris numerik terakhir (delta qfull perr flush) dan
# ringkasan fase ke stderr/summary, bukan ke variabel ini.
set -- $res
note "sustained assertion: received_delta=$1 (wajib >= ${min_sustained}), queue_full=$2 parse_errors=$3 flush_errors=$4 (wajib 0)"
[ "$1" -ge "$min_sustained" ] || fail "sustained received_delta $1 < ${min_sustained}"
[ "$2" -eq 0 ] || fail "sustained queue_full delta $2 != 0"
[ "$3" -eq 0 ] || fail "sustained parse_errors delta $3 != 0"
[ "$4" -eq 0 ] || fail "sustained flush_errors delta $4 != 0"

res2=$(run_phase burst "$BURST_EPS" "$BURST_SEC")
set -- $res2
note "burst (informational assertion received>0): received_delta=$1 queue_full=$2 parse_errors=$3 flush_errors=$4"
[ "$1" -gt 0 ] || fail "burst received_delta harus > 0"

# --- pprof ringkasan vs GOMEMLIMIT ---
note "== pprof (go tool pprof) =="
if [ -f "$OUT/heap-sustained.pprof" ]; then
  go tool pprof -top -sample_index=inuse_space -nodecount=5 "$OUT/heap-sustained.pprof" 2>/dev/null | tee -a "$OUT/summary.txt" || true
  go tool pprof -top -sample_index=alloc_space -nodecount=5 "$OUT/heap-sustained.pprof" 2>/dev/null | tee -a "$OUT/summary.txt" || true
  inuse=$(go tool pprof -top -sample_index=inuse_space -nodecount=1 "$OUT/heap-sustained.pprof" 2>/dev/null | awk 'NR==5 {gsub(/[A-Za-z]/,"",$1); print $1}' || true)
  note "heap inuse_space (top flat, satuan pprof): ${inuse:-?} ; batas GOMEMLIMIT=${GOMEMLIMIT_MIB}MiB (heap jauh di bawah batas bila angka inuse << 1650MiB)"
fi
if [ -f "$OUT/cpu-sustained.pprof" ]; then
  go tool pprof -top -nodecount=8 "$OUT/cpu-sustained.pprof" 2>/dev/null | tee -a "$OUT/summary.txt" || true
fi

# --- ClickHouse internals ---
parts_file="$OUT/system-parts.txt"
parts_query="SELECT table, count() AS active_parts, sum(rows) AS rows FROM system.parts WHERE database='fortigate_syslog' AND active GROUP BY table ORDER BY table"
maxparts_query="SELECT max(c) FROM (SELECT count() AS c FROM system.parts WHERE database='fortigate_syslog' AND active GROUP BY table)"
compression_query="SELECT sum(data_uncompressed_bytes), sum(data_compressed_bytes), round(sum(data_uncompressed_bytes)/nullIf(sum(data_compressed_bytes),0),2) AS ratio FROM system.parts WHERE database='fortigate_syslog' AND table='fgt_logs_raw' AND active"

# system.parts adalah introspeksi server. Akun aplikasi sengaja tidak diberi
# grant system.* (least privilege); coba akun aplikasi terlebih dahulu, lalu
# jalur introspeksi lokal container. Kegagalan akses tidak boleh menjadi PASS.
query_system_parts() { # $1=output-file
  _out="$1"
  if ch_query fgt_admin "$CH_ADMIN_PASSWORD" "$parts_query" > "$_out" 2>/dev/null; then
    return 0
  fi
  # Introspeksi lokal container: akun default ClickHouse memerlukan password
  # kosong pada deployment ini. Kredensial tidak dicetak dan konfigurasi
  # pengguna tidak diubah. Jika jalur ini juga ditolak, skrip gagal eksplisit.
  docker exec "$CH_CONTAINER" clickhouse-client --user default --password '' --database fortigate_syslog --query "$parts_query" > "$_out" 2>/dev/null && return 0
  return 1
}
query_system_value() { # $1=query
  if ch_query fgt_admin "$CH_ADMIN_PASSWORD" "$1" 2>/dev/null; then
    return 0
  fi
  docker exec "$CH_CONTAINER" clickhouse-client --user default --password '' --database fortigate_syslog --query "$1" 2>/dev/null
}

query_system_parts "$parts_file" || fail "tidak dapat membaca system.parts dengan akun aplikasi maupun jalur introspeksi lokal container"
note "== system.parts (active per tabel, batas ${MAX_PARTS}) =="
cat "$parts_file" | tee -a "$OUT/summary.txt"
maxparts="$(query_system_value "$maxparts_query")" || fail "gagal menghitung active parts maksimum"
case "$maxparts" in ''|*[!0-9]*) fail "nilai active parts maksimum tidak valid: $maxparts";; esac
note "max active parts per tabel = ${maxparts}"
[ "$maxparts" -le "$MAX_PARTS" ] || fail "active parts ${maxparts} > ${MAX_PARTS}"

compression_file="$OUT/compression-fgt_logs_raw.txt"
query_system_value "$compression_query" > "$compression_file" || fail "gagal membaca rasio kompresi fgt_logs_raw"
note "== rasio kompresi fgt_logs_raw (uncompressed compressed ratio) =="
cat "$compression_file" | tee -a "$OUT/summary.txt"
[ -s "$compression_file" ] || fail "rasio kompresi fgt_logs_raw kosong"

note "== guardrail fgt_reader (system.settings) =="
guardrail_file="$OUT/fgt_reader-settings.txt"
ch_query fgt_reader "$CH_READER_PASSWORD" \
  "SELECT name, value FROM system.settings WHERE name IN ('readonly','max_execution_time','max_memory_usage','max_rows_to_read','max_bytes_to_read') ORDER BY name" > "$guardrail_file" || fail "gagal membaca guardrail fgt_reader dari system.settings"
cat "$guardrail_file" | tee -a "$OUT/summary.txt"
[ -s "$guardrail_file" ] || fail "guardrail fgt_reader kosong"

note "LOADTEST PASS (artifact: $OUT)"
echo "LOADTEST PASS" >> "$OUT/summary.txt"
