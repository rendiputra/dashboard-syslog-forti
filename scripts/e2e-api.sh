#!/bin/sh
# E2E Fase 3: DB + ingestor seed + fgt-api, lalu uji integrasi HTTP.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
set -a; [ -f .env ] && . ./.env; set +a

export ALLOWED_SOURCE_IPS="${ALLOWED_SOURCE_IPS:-10.10.0.1,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8}"

make up-db
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build fgt-ingestor fgt-api
sleep 5

# Seed via sysloggen ke ingestor dev (port host 5142 ter-mapping).
go run ./cmd/sysloggen --target 127.0.0.1:5142 --eps 50 --count 65 --devid FG01 || true
sleep 4

export BOOTSTRAP_ADMIN_USER="${BOOTSTRAP_ADMIN_USER:-}"
export BOOTSTRAP_ADMIN_PASSWORD="${BOOTSTRAP_ADMIN_PASSWORD:-}"
go test -tags=integration ./test/integration/ -v -count=1 -timeout 300s

echo "E2E API selesai."
