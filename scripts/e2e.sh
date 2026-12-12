#!/bin/sh
# E2E Fase 2: nyalakan DB, jalankan uji integrasi Go, tampilkan ringkasan.
# Prasyarat: .env terisi (make gen-ch-passwords sudah pernah jalan).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

if [ ! -f .env ]; then
  echo "ERROR: .env tidak ditemukan" >&2; exit 1
fi
set -a; . ./.env; set +a

make up-db

export CH_DSN_E2E="clickhouse://fgt_ingestor:${CH_INGESTOR_PASSWORD}@127.0.0.1:9000/fortigate_syslog?compress=lz4"
go test -tags=integration ./test/integration/ -v -count=1 -timeout 180s

echo "E2E selesai. Container tetap berjalan (make down untuk berhenti, make reset-db untuk bersih)."
