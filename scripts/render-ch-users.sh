#!/bin/sh
# Render deploy/clickhouse/users.d/roles.xml dari template + password di .env.
# Password tidak pernah masuk repo: roles.xml hasil render ter-gitignore.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
ENV_FILE="$ROOT/.env"
TEMPLATE="$ROOT/deploy/clickhouse/roles.xml.template"
OUT="$ROOT/deploy/clickhouse/users.d/roles.xml"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: .env tidak ditemukan (salin dari .env.example lalu isi)" >&2
  exit 1
fi
if [ ! -f "$TEMPLATE" ]; then
  echo "ERROR: template tidak ditemukan: $TEMPLATE" >&2
  exit 1
fi

get_env() {
  # Ambil nilai VAR=... dari .env (baris terakhir menang, tanpa quote handling).
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1
}

ADMIN=$(get_env CH_ADMIN_PASSWORD)
ING=$(get_env CH_INGESTOR_PASSWORD)
READER=$(get_env CH_READER_PASSWORD)

if [ -z "$ADMIN" ] || [ -z "$ING" ] || [ -z "$READER" ]; then
  echo "ERROR: CH_ADMIN_PASSWORD / CH_INGESTOR_PASSWORD / CH_READER_PASSWORD kosong di .env" >&2
  exit 1
fi

sha256_hex() {
  # Portabel macOS (shasum) dan Linux (sha256sum/openssl).
  if command -v sha256sum >/dev/null 2>&1; then
    printf '%s' "$1" | sha256sum | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    printf '%s' "$1" | shasum -a 256 | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    printf '%s' "$1" | openssl dgst -sha256 | awk '{print $NF}'
  else
    echo "ERROR: tidak ada sha256sum/shasum/openssl" >&2
    exit 1
  fi
}

ADMIN_HASH=$(sha256_hex "$ADMIN")
ING_HASH=$(sha256_hex "$ING")
READER_HASH=$(sha256_hex "$READER")

mkdir -p "$(dirname -- "$OUT")"
sed -e "s/REPLACE_WITH_ADMIN_SHA256/$ADMIN_HASH/" \
    -e "s/REPLACE_WITH_INGESTOR_SHA256/$ING_HASH/" \
    -e "s/REPLACE_WITH_READER_SHA256/$READER_HASH/" \
    "$TEMPLATE" > "$OUT"

if grep -q 'REPLACE_WITH_' "$OUT"; then
  echo "ERROR: placeholder tersisa di $OUT" >&2
  exit 1
fi

echo "Rendered: $OUT"
