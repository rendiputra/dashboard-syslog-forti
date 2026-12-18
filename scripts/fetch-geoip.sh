#!/usr/bin/env bash
# Fetch an offline GeoIP City .mmdb database into the local ./geoip folder
# (mounted read-only into fgt-api at /data/geoip).
#
# Supported providers:
#   1. MaxMind GeoLite2-City (requires MAXMIND_ACCOUNT_ID + MAXMIND_LICENSE_KEY)
#      Usage: MAXMIND_ACCOUNT_ID=... MAXMIND_LICENSE_KEY=... ./scripts/fetch-geoip.sh
#   2. DB-IP City Lite (free, CC BY 4.0, no account):
#      Usage: ./scripts/fetch-geoip.sh --dbip
#
# The downloaded file is never committed to Git (*.mmdb and geoip/ are ignored).
# Never run automatically by tests.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${GEOIP_DIR:-$ROOT_DIR/geoip}"
MODE="auto"

usage() {
  cat <<'EOF'
Usage: scripts/fetch-geoip.sh [--dbip | --maxmind] [--dir DIR]

  --dbip     Download DB-IP City Lite (free, CC BY 4.0) into DIR.
  --maxmind  Download MaxMind GeoLite2-City using MAXMIND_ACCOUNT_ID and
             MAXMIND_LICENSE_KEY environment variables.
  --dir DIR  Target folder mounted read-only at /data/geoip (default: ./geoip).
EOF
}

while (($# > 0)); do
  case "$1" in
    --dbip) MODE="dbip"; shift ;;
    --maxmind) MODE="maxmind"; shift ;;
    --dir)
      if (($# < 2)); then
        echo "error: --dir requires a path" >&2
        exit 2
      fi
      TARGET_DIR="$2"
      shift 2
      ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "error: unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if ! command -v curl >/dev/null 2>&1; then
  echo "error: curl is required" >&2
  exit 1
fi

mkdir -p "$TARGET_DIR"
TMP_DIR="$(mktemp -d)"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

verify_mmdb() {
  local file="$1"
  if [[ ! -s "$file" ]]; then
    echo "error: downloaded database is empty: $file" >&2
    exit 1
  fi
  # MaxMind DB metadata marker; ensures the file is not an HTML error page.
  if ! grep -a -q $'\xab\xcd\xefMaxMind.com' "$file"; then
    echo "error: downloaded file is not a valid MaxMind DB (.mmdb): $file" >&2
    exit 1
  fi
}

download_dbip() {
  local current previous month url output ok=0
  current="$(date -u +%Y-%m)"
  previous="$(date -u -v-1m +%Y-%m 2>/dev/null || date -u -d '1 month ago' +%Y-%m 2>/dev/null || true)"
  echo "Downloading DB-IP City Lite (CC BY 4.0)..."
  for month in "$current" "$previous"; do
    [[ -n "$month" ]] || continue
    url="https://download.db-ip.com/free/dbip-city-lite-${month}.mmdb.gz"
    if curl -fsSL --retry 2 "$url" -o "$TMP_DIR/dbip-city-lite.mmdb.gz"; then
      output="$TARGET_DIR/dbip-city-lite-${month}.mmdb"
      gzip -dc "$TMP_DIR/dbip-city-lite.mmdb.gz" > "$output"
      verify_mmdb "$output"
      echo "GeoIP City database ready: $output"
      ok=1
      break
    fi
  done
  if [[ "$ok" -ne 1 ]]; then
    echo "error: failed to download DB-IP City Lite for ${current} or ${previous}" >&2
    exit 1
  fi
  DBIP_OUTPUT="$TARGET_DIR/dbip-city-lite-${month}.mmdb"
}

download_maxmind() {
  if [[ -z "${MAXMIND_ACCOUNT_ID:-}" || -z "${MAXMIND_LICENSE_KEY:-}" ]]; then
    echo "error: MAXMIND_ACCOUNT_ID and MAXMIND_LICENSE_KEY must be set for --maxmind" >&2
    exit 1
  fi
  echo "Downloading MaxMind GeoLite2-City..."
  local url="https://download.maxmind.com/geoip/databases/GeoLite2-City/download?suffix=tar.gz"
  curl -fsSL --retry 2 -u "${MAXMIND_ACCOUNT_ID}:${MAXMIND_LICENSE_KEY}" "$url" -o "$TMP_DIR/GeoLite2-City.tar.gz"
  tar -xzf "$TMP_DIR/GeoLite2-City.tar.gz" -C "$TMP_DIR"
  local found
  found="$(find "$TMP_DIR" -type f -name 'GeoLite2-City.mmdb' -print -quit)"
  if [[ -z "$found" ]]; then
    echo "error: GeoLite2-City.mmdb not found in downloaded archive" >&2
    exit 1
  fi
  local output="$TARGET_DIR/GeoLite2-City.mmdb"
  cp "$found" "$output"
  verify_mmdb "$output"
  echo "GeoIP City database ready: $output"
  MAXMIND_OUTPUT="$output"
}

if [[ "$MODE" == "dbip" ]]; then
  download_dbip
elif [[ "$MODE" == "maxmind" ]]; then
  download_maxmind
elif [[ -n "${MAXMIND_ACCOUNT_ID:-}" && -n "${MAXMIND_LICENSE_KEY:-}" ]]; then
  download_maxmind
else
  echo "error: choose a provider:" >&2
  echo "  - free, no account: ./scripts/fetch-geoip.sh --dbip" >&2
  echo "  - MaxMind GeoLite2-City: set MAXMIND_ACCOUNT_ID and MAXMIND_LICENSE_KEY" >&2
  exit 1
fi

echo "Restart API/web to activate GeoIP City:"
echo "  docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build fgt-api fgt-web"
