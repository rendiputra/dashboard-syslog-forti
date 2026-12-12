SHELL := /bin/sh
UNAME_S := $(shell uname -s)

ifeq ($(UNAME_S),Darwin)
COMPOSE := docker compose -f docker-compose.yml -f docker-compose.dev.yml
else
COMPOSE := docker compose -f docker-compose.yml
endif

.PHONY: help up-db down reset-db verify-ch verify-pg gen-ch-passwords

help:
	@printf '%s\n' 'up-db          Render roles.xml bila perlu lalu nyalakan clickhouse+postgres (menunggu healthy)' 'down           Hentikan semua service (volume dipertahankan)' 'reset-db       HAPUS volume DB lalu nyalakan ulang (destruktif)' 'verify-ch      Uji ClickHouse: skema, fgt_reader readonly, rollup anti double-count' 'verify-pg      Uji PostgreSQL: 7 tabel + constraint role' 'gen-ch-passwords  Render deploy/clickhouse/users.d/roles.xml dari .env'

gen-ch-passwords:
	./scripts/render-ch-users.sh

## up-db memastikan roles.xml ter-render sebelum compose up (revisi wajib 3).
up-db:
	@if [ ! -f deploy/clickhouse/users.d/roles.xml ]; then \
		echo 'roles.xml belum ada — me-render dari .env ...'; \
		./scripts/render-ch-users.sh; \
	fi
	$(COMPOSE) up -d clickhouse postgres
	$(COMPOSE) up -d --wait --wait-timeout 180 clickhouse postgres

down:
	$(COMPOSE) down

reset-db:
	$(COMPOSE) down -v
	$(MAKE) up-db

verify-ch:
	ch=$$(docker compose ps -q clickhouse); \
	if [ -z "$$ch" ]; then echo 'clickhouse tidak berjalan (jalankan make up-db)'; exit 1; fi; \
	set -a; [ -f .env ] && . ./.env; set +a; \
	echo '== 15 tabel target + 7 MV (system.tables) =='; \
	docker exec -e CLICKHOUSE_PASSWORD="$$CH_ADMIN_PASSWORD" $$ch clickhouse-client --user fgt_admin --password "$$CH_ADMIN_PASSWORD" --query "SELECT name, engine FROM system.tables WHERE database='fortigate_syslog' ORDER BY name"; \
	echo '== total tabel (target 15) =='; \
	docker exec -e CLICKHOUSE_PASSWORD="$$CH_ADMIN_PASSWORD" $$ch clickhouse-client --user fgt_admin --password "$$CH_ADMIN_PASSWORD" --query "SELECT count() FROM system.tables WHERE database='fortigate_syslog' AND engine != 'MaterializedView'"; \
	echo '== total MV (target 7) =='; \
	docker exec -e CLICKHOUSE_PASSWORD="$$CH_ADMIN_PASSWORD" $$ch clickhouse-client --user fgt_admin --password "$$CH_ADMIN_PASSWORD" --query "SELECT count() FROM system.tables WHERE database='fortigate_syslog' AND engine='MaterializedView'"; \
	echo '== fgt_reader SELECT (harus berhasil) =='; \
	docker exec -e CH_READER_PASSWORD="$$CH_READER_PASSWORD" $$ch clickhouse-client --user fgt_reader --password "$$CH_READER_PASSWORD" --database fortigate_syslog --query "SELECT count() FROM fgt_logs_raw"; \
	echo '== fgt_reader INSERT (harus DITOLAK) =='; \
	if docker exec -e CH_READER_PASSWORD="$$CH_READER_PASSWORD" $$ch clickhouse-client --user fgt_reader --password "$$CH_READER_PASSWORD" --database fortigate_syslog --query "INSERT INTO fgt_logs_raw (logid) VALUES ('0000000013')" 2>/dev/null; then echo 'GAGAL: fgt_reader berhasil INSERT (readonly tidak aktif)'; exit 1; else echo 'OK: INSERT ditolak (readonly aktif)'; fi; \
	echo '== fgt_ingestor INSERT 2 baris uji =='; \
	docker exec -e CH_INGESTOR_PASSWORD="$$CH_INGESTOR_PASSWORD" $$ch clickhouse-client --user fgt_ingestor --password "$$CH_INGESTOR_PASSWORD" --database fortigate_syslog --query "INSERT INTO fgt_logs_raw (ts, ingest_ts, devid, vd, logid, type, sentbyte, rcvdbyte, sentdelta, rcvddelta, has_delta, eff_sentbyte, eff_rcvdbyte) VALUES (now64(3), now64(3), 'FGTEST', 'root', '0000000013', 'traffic', 1000, 2000, 0, 0, 0, 1000, 2000), (now64(3), now64(3), 'FGTEST', 'root', '0000000020', 'traffic', 50000, 60000, 500, 600, 1, 500, 600)"; \
	echo '== agg_traffic_bandwidth_1m (target closed_cnt=1 sent_bytes=1500) =='; \
	docker exec -e CLICKHOUSE_PASSWORD="$$CH_ADMIN_PASSWORD" $$ch clickhouse-client --user fgt_admin --password "$$CH_ADMIN_PASSWORD" --database fortigate_syslog --query "SELECT sum(closed_cnt) AS closed_cnt, sum(sent_bytes) AS sent_bytes FROM agg_traffic_bandwidth_1m WHERE devid='FGTEST'"; \
	echo '== agg_traffic_talkers_5m via sumMerge (target closed_cnt=1 sent_bytes=1500) =='; \
	docker exec -e CLICKHOUSE_PASSWORD="$$CH_ADMIN_PASSWORD" $$ch clickhouse-client --user fgt_admin --password "$$CH_ADMIN_PASSWORD" --database fortigate_syslog --query "SELECT sumMerge(closed_cnt) AS closed_cnt, sumMerge(sent_bytes) AS sent_bytes FROM agg_traffic_talkers_5m WHERE devid='FGTEST'"

verify-pg:
	pg=$$(docker compose ps -q postgres); \
	if [ -z "$$pg" ]; then echo 'postgres tidak berjalan (jalankan make up-db)'; exit 1; fi; \
	set -a; [ -f .env ] && . ./.env; set +a; \
	echo '== tabel (target 7) =='; \
	docker exec -e PGPASSWORD="$$PG_PASSWORD" $$pg psql -U fgt_app -d fgt_dashboard -Atc "SELECT string_agg(tablename, ', ' ORDER BY tablename) FROM pg_tables WHERE schemaname='public'"; \
	echo '== INSERT role valid (harus berhasil) lalu ROLLBACK =='; \
	docker exec -e PGPASSWORD="$$PG_PASSWORD" $$pg psql -U fgt_app -d fgt_dashboard -v ON_ERROR_STOP=1 -c "BEGIN; INSERT INTO users (username, password_hash, role) VALUES ('__verify_admin', 'x', 'admin'); SELECT role FROM users WHERE username='__verify_admin'; ROLLBACK;"; \
	echo '== INSERT role invalid (harus DITOLAK) =='; \
	if docker exec -e PGPASSWORD="$$PG_PASSWORD" $$pg psql -U fgt_app -d fgt_dashboard -v ON_ERROR_STOP=1 -c "INSERT INTO users (username, password_hash, role) VALUES ('__verify_bad', 'x', 'superuser')" 2>/dev/null; then echo 'GAGAL: role invalid diterima'; exit 1; else echo 'OK: role invalid ditolak (CHECK constraint aktif)'; fi
