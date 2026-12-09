#!/bin/sh
# SRS 5.5: restore is tested monthly and must finish within 2 hours.
# Restores the newest dump into a scratch database, checks it has data, and
# prints the elapsed time. Run monthly (cron / scheduler) and record the result.
set -eu
export PGHOST="${BACKUP_DB_HOST:-postgres}"
export PGUSER="${POSTGRES_USER}"
export PGPASSWORD="${POSTGRES_PASSWORD}"
SCRATCH="restore_test_$(date +%s)"
LATEST="$(ls -1t /backups/dump_*.dump | head -n 1)"
START="$(date +%s)"
createdb "$SCRATCH"
trap 'dropdb --if-exists "$SCRATCH"' EXIT
pg_restore --no-owner -d "$SCRATCH" "$LATEST"
ROWS="$(psql -At -d "$SCRATCH" -c 'SELECT count(*) FROM import_purchase_orders')"
ELAPSED=$(( $(date +%s) - START ))
echo "restore-test: file=${LATEST} purchase_orders=${ROWS} elapsed=${ELAPSED}s (limit 7200s)"
[ "$ELAPSED" -le 7200 ]
