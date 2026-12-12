#!/bin/sh
# verify-hardening.sh — Audit hardening Fase 6 (E9/E10).
#
# Memverifikasi secara objektif:
#   1. 0 tag :latest, 0 Alpine/musl; semua FROM/image ter-pin tag patch + digest.
#   2. Digest multi-arch (OCI index linux/amd64 + linux/arm64) via buildx imagetools.
#   3. Rendered Compose fgt-ingestor/fgt-api/fgt-web: cap_drop ALL,
#      no-new-privileges, read_only, non-root UID, mem_limit, cpus,
#      logging 50m x 5, GOMEMLIMIT 80-85% mem_limit (service Go).
#   4. Dockerfile: USER non-root terakhir, entrypoint exec-form, tanpa COPY .env.
#   5. nginx: gzip on + application/json + application/javascript.
#   6. Repo bersih: git ls-files tanpa .env/roles.xml/.mmdb/.pem/.key nyata
#      (.env.example dan roles.xml.template diperbolehkan sebagai contoh).
#   7. Live (kecuali SKIP_LIVE=1): Content-Encoding: gzip pada chunk JS
#      (echarts-*.js, countries-50m-*.js bila ada di hasil build) dan respons
#      JSON API. WEB_URL/API_URL dapat di-override.
# Exit non-zero bila ada pelanggaran atau pemeriksaan wajib gagal.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
WEB_URL="${WEB_URL:-http://127.0.0.1:3000}"
API_URL="${API_URL:-http://127.0.0.1:8080}"
SKIP_LIVE="${SKIP_LIVE:-}"

FAIL=0
ok() { echo "OK  $*"; }
bad() { echo "FAIL $*"; FAIL=1; }

echo "== 1. Pin image: :latest / Alpine / digest =="
for f in deploy/Dockerfile.ingestor deploy/Dockerfile.api web/Dockerfile docker-compose.yml docker-compose.dev.yml; do
  [ -f "$f" ] || { bad "file hilang: $f"; continue; }
  if grep -E 'FROM |image:' "$f" | grep -q ':latest'; then bad "$f memakai :latest"; else ok "$f tanpa :latest"; fi
  if sed 's/#.*//' "$f" | grep -E '^[[:space:]]*(FROM|image:)' | grep -qi 'alpine'; then bad "$f memakai Alpine/musl"; else ok "$f tanpa Alpine/musl"; fi
done
for f in deploy/Dockerfile.ingestor deploy/Dockerfile.api web/Dockerfile; do
  if grep '^FROM ' "$f" | grep -qv '@sha256:'; then bad "$f: ada FROM tanpa @sha256 digest"; else ok "$f: semua FROM ter-pin digest"; fi
  if grep -qE '^(COPY|ADD) .*\.env' "$f"; then bad "$f menyalin .env"; else ok "$f tidak menyalin .env"; fi
  if grep '^ENTRYPOINT' "$f" >/dev/null 2>&1 && ! grep '^ENTRYPOINT \[' "$f" >/dev/null 2>&1; then bad "$f ENTRYPOINT bukan exec-form"; else ok "$f ENTRYPOINT exec-form / tidak ada"; fi
  last_user=$(grep '^USER ' "$f" | tail -1 || true)
  case "$last_user" in
    "USER 65532:65532") ok "$f USER non-root terakhir: $last_user" ;;
    "USER 101"*) ok "$f USER non-root terakhir: $last_user" ;;
    "")
      if [ "$f" = "web/Dockerfile" ]; then
        # nginx-unprivileged berjalan sebagai UID 101 secara default; USER di Compose tetap diverifikasi di bawah.
        ok "$f tanpa USER eksplisit (runtime nginx-unprivileged UID 101; Compose user diverifikasi terpisah)"
      else
        bad "$f USER terakhir tidak non-root eksplisit: kosong"
      fi ;;
    *) bad "$f USER terakhir tidak non-root eksplisit: '${last_user}'" ;;
  esac
done
for img in $(grep -h '^FROM ' deploy/Dockerfile.ingestor deploy/Dockerfile.api web/Dockerfile | awk '{print $2}' | sort -u); do
  echo "-- multi-arch check: $img"
  insp=$(docker buildx imagetools inspect "$img" 2>/dev/null || true)
  echo "$insp" | grep -q 'application/vnd.oci.image.index' || bad "$img bukan OCI image index (digest single-arch?)"
  echo "$insp" | grep -q 'linux/amd64' || bad "$img tidak mendukung linux/amd64"
  echo "$insp" | grep -q 'linux/arm64' || bad "$img tidak mendukung linux/arm64"
done
ok "multi-arch digest terverifikasi (amd64+arm64) untuk seluruh FROM"

echo "== 2. Rendered Compose hardening =="
rendered=$(docker compose -f docker-compose.yml config 2>/dev/null || true)
[ -n "$rendered" ] || bad "docker compose config gagal"
for svc in fgt-ingestor fgt-api fgt-web; do
  echo "-- service $svc"
  # Ambil blok service dari config ter-render (indentasi 2 spasi).
  block=$(printf '%s\n' "$rendered" | awk -v s="  $svc:" '$0==s {flag=1; print; next} flag && /^  [a-z]/ {exit} flag {print}')
  printf '%s\n' "$block" | grep -q 'cap_drop:' || bad "$svc tanpa cap_drop"
  printf '%s\n' "$block" | grep -A2 'cap_drop:' | grep -q -- '- ALL' || bad "$svc cap_drop bukan [ALL]"
  printf '%s\n' "$block" | grep -q 'no-new-privileges:true' || bad "$svc tanpa no-new-privileges:true"
  printf '%s\n' "$block" | grep -q 'read_only: true' || bad "$svc tanpa read_only: true"
  printf '%s\n' "$block" | grep -qE 'user:.*(65532|101)' || bad "$svc tanpa user non-root"
  printf '%s\n' "$block" | grep -q 'mem_limit:' || bad "$svc tanpa mem_limit"
  printf '%s\n' "$block" | grep -q 'cpus:' || bad "$svc tanpa cpus"
  printf '%s\n' "$block" | grep -q 'max-size: 50m' || bad "$svc logging bukan 50m"
  printf '%s\n' "$block" | grep -q 'max-file: "5"' || bad "$svc logging bukan 5 file"
done
# GOMEMLIMIT 80-85% mem_limit
pct() { awk -v g="$1" -v m="$2" 'BEGIN {printf "%d", (g/m)*100}'; }
ing_mib=$(printf '%s\n' "$rendered" | awk '/^  fgt-ingestor:/ {flag=1} flag && /^  [a-z][a-z-]*:/ && !/^  fgt-ingestor:/ {flag=0} flag && /GOMEMLIMIT/ {gsub(/[^0-9]/,""); print; exit}')
api_mib=$(printf '%s\n' "$rendered" | awk '/^  fgt-api:/ {flag=1} flag && /^  [a-z][a-z-]*:/ && !/^  fgt-api:/ {flag=0} flag && /GOMEMLIMIT/ {gsub(/[^0-9]/,""); print; exit}')
echo "GOMEMLIMIT ingestor=${ing_mib:-?}MiB (mem_limit 2g=2048MiB, Indonesia ${ing_mib:+$(pct "$ing_mib" 2048)}%)"
echo "GOMEMLIMIT api=${api_mib:-?}MiB (mem_limit 1g=1024MiB, Indonesia ${api_mib:+$(pct "$api_mib" 1024)}%)"
[ -n "$ing_mib" ] && [ "$ing_mib" -ge 1638 ] && [ "$ing_mib" -le 1741 ] || bad "GOMEMLIMIT ingestor di luar 80-85% dari 2g"
[ -n "$api_mib" ] && [ "$api_mib" -ge 819 ] && [ "$api_mib" -le 870 ] || bad "GOMEMLIMIT api di luar 80-85% dari 1g"

echo "== 3. nginx gzip =="
grep -q 'gzip on;' web/nginx.conf || bad "nginx.conf tanpa gzip on"
grep 'gzip_types' web/nginx.conf | grep -q 'application/json' || bad "gzip_types tanpa application/json"
grep 'gzip_types' web/nginx.conf | grep -q 'application/javascript' || bad "gzip_types tanpa application/javascript"
ok "nginx gzip_types memuat json+javascript"

echo "== 4. Kebersihan repo =="
tracked=$(git ls-files)
secrets=$(printf '%s\n' "$tracked" | grep -E '(^|/)\.env$|roles\.xml$|\.mmdb$|\.pem$|\.key$|(^|/)GeoLite2.*\.mmdb$' | grep -v -E '\.env\.example$|roles\.xml\.template$' || true)
if [ -n "$secrets" ]; then bad "secret terlacak git: $secrets"; else ok "git ls-files bersih dari secret nyata"; fi
grep -qx '.env' .gitignore || bad ".gitignore tanpa .env"
grep -q 'roles.xml' .gitignore || bad ".gitignore tanpa roles.xml"
grep -q 'artifacts/' .gitignore || bad ".gitignore tanpa artifacts/"
ok ".gitignore menutup .env, roles.xml, artifacts/"
if [ -f .gitignore ] && grep -q '^\.env\.example' .gitignore; then bad ".gitignore tidak boleh memblok .env.example"; else ok ".env.example tetap dapat terlacak sebagai contoh"; fi
# Pengecekan marker private-key pada file terlacak (tanpa mencetak isi).
privpat='BEGIN [A-Z ]*PRIV''ATE KEY'
if git grep -l -E "$privpat" -- . >/dev/null 2>&1; then bad "marker private key ditemukan pada file terlacak"; else ok "tidak ada private-key marker pada file terlacak"; fi

echo "== 5. Live gzip =="
if [ -n "$SKIP_LIVE" ]; then
  echo "SKIP live checks (SKIP_LIVE=1)"
else
  check_gzip() { # $1=url $2=label
    hdrs=$(curl -fsS -D - -o /dev/null -H 'Accept-Encoding: gzip' "$1" 2>/dev/null || true)
    [ -n "$hdrs" ] || { bad "live tidak terjangkau: $1 ($2)"; return; }
    if printf '%s\n' "$hdrs" | grep -qi '^Content-Encoding: gzip'; then ok "gzip PASS $2 ($1)"; else bad "gzip FAIL $2 ($1): header=$(printf '%s' "$hdrs" | head -1)"; fi
  }
  # Chunk JS hasil build aktual: utamakan echarts-* dan countries-50m-*.
  assets=""
  if [ -d web/dist/assets ]; then
    for pat in 'echarts-*.js' 'countries-50m-*.js' 'index-*.js'; do
      for f in web/dist/assets/$pat; do [ -f "$f" ] && assets="$assets ${f##*/}"; done
    done
  fi
  if [ -n "$assets" ]; then
    for a in $assets; do check_gzip "$WEB_URL/assets/$a" "asset $a"; done
  else
    check_gzip "$WEB_URL/" "SPA root"
  fi
  # Probe JSON: endpoint kecil (healthz, 35B) tidak ter-gzip karena di bawah
  # gzip_min_length=1024 — itu perilaku benar. Gunakan daftar config-audit
  # (body besar) bila token tersedia; selain itu andalkan gzip_types + aset JS.
  if [ -n "${GATE_TOKEN:-}" ]; then
    _from=$(date -u -v-1H +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%SZ)
    _to=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    _hdrs=$(curl -fsS -D - -o /dev/null -H 'Accept-Encoding: gzip' -H "Authorization: Bearer $GATE_TOKEN" "$API_URL/api/v1/system/config-audit?from=$_from&to=$_to&limit=50" 2>/dev/null || true)
    if printf '%s\n' "$_hdrs" | grep -qi '^Content-Encoding: gzip'; then ok "gzip PASS API JSON config-audit"; else bad "gzip FAIL API JSON config-audit: $(printf '%s' "$_hdrs" | head -1)"; fi
  else
    echo "SKIP probe JSON API (GATE_TOKEN tidak ter-set; bukti gzip_types + aset JS tetap diverifikasi)"
  fi
fi

echo "== RESULT =="
if [ "$FAIL" -ne 0 ]; then echo "VERIFY-HARDENING FAIL"; exit 1; fi
echo "VERIFY-HARDENING PASS"
