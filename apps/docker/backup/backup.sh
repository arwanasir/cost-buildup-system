#!/bin/sh
# SRS 5.5: automated database backups every 6 hours, point-in-time recovery to
# within 1 hour. Each run takes a logical dump (pg_dump -Fc) and a physical base
# backup (pg_basebackup); WAL segments are archived continuously by Postgres
# (archive_timeout=15min) so any moment since the last base backup can be restored.
set -eu

INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-21600}"   # 6 hours
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
export PGHOST="${BACKUP_DB_HOST:-postgres}"
export PGUSER="${POSTGRES_USER}"
export PGPASSWORD="${POSTGRES_PASSWORD}"
DB="${POSTGRES_DB}"

run_backup() {
  # set -e is ignored inside a function called with ||, so fail explicitly.
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  echo "[backup] ${ts} starting"
  pg_dump -Fc -d "$DB" -f "/backups/dump_${ts}.dump.partial" || return 1
  mv "/backups/dump_${ts}.dump.partial" "/backups/dump_${ts}.dump"
  mkdir -p "/backups/base_${ts}"
  pg_basebackup -D "/backups/base_${ts}" -Ft -z -X none -c fast || return 1
  echo "[backup] ${ts} done"
  find /backups -maxdepth 1 -name 'dump_*' -mtime +"$RETENTION_DAYS" -delete
  find /backups -maxdepth 1 -name 'base_*' -mtime +"$RETENTION_DAYS" -exec rm -rf {} +
  find /wal_archive -type f -mtime +"$RETENTION_DAYS" -delete
}

while true; do
  run_backup || echo "[backup] FAILED at $(date -u +%FT%TZ)" >&2
  sleep "$INTERVAL_SECONDS"
done
