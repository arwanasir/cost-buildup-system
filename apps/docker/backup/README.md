# Backups and recovery (SRS 5.5)

| SRS requirement | How it is met |
| --- | --- |
| Automated backups every 6 hours | `db-backup` service runs `backup.sh` every 6 h (`BACKUP_INTERVAL_SECONDS`): `pg_dump -Fc` + `pg_basebackup` into the `db_backups` volume |
| Point-in-time recovery within 1 hour | Postgres archives WAL continuously (`archive_mode=on`, `archive_timeout=900`) into the `wal_archive` volume, so recovery is possible to within ~15 min |
| Restore tested monthly, under 2 hours | `restore-test.sh` restores the newest dump into a scratch DB, checks data and fails if it takes over 2 h |

Retention is 30 days (`BACKUP_RETENTION_DAYS`). **Copy the `db_backups` and `wal_archive` volumes off the DB host** (object storage / second site) – a backup on the same disk is not a backup.

## Run the monthly restore test
```
docker compose exec db-backup sh /scripts/restore-test.sh
```

## Point-in-time recovery
1. Stop the app and Postgres.
2. Unpack the newest `base_<ts>/base.tar.gz` (before the target time) into an empty data directory.
3. Create `recovery.signal` and set `restore_command = 'cp /wal_archive/%f %p'` and `recovery_target_time = '<YYYY-MM-DD HH:MM:SS+00>'` in `postgresql.auto.conf`.
4. Start Postgres; it replays WAL to the target, then promote and start the app.

Documents in MinIO are not covered by Postgres backups – mirror the bucket separately (`mc mirror`) or enable bucket versioning/replication.
