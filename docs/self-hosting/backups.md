# Backups and restores

Everything that matters lives in the PostgreSQL database; the app container is stateless and can be
rebuilt from its image. A backup therefore has two parts:

1. a **consistent dump of the database**;
2. a copy of **`.env`** (and your compose file), so you can restore the same secrets and settings.

Keep both off the server, encrypted. Losing `BETTER_AUTH_SECRET` signs everybody out; losing
`SHARE_LINK_SECRET` invalidates every share link. Neither is stored in the database.

## Take a backup

The `postgres` image ships `pg_dump`, and the container already knows the database name and user, so
a custom-format dump is one command:

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'pg_dump --format=custom --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  > "fairhour-$(date +%F-%H%M).dump"
```

`--format=custom` is compressed and lets `pg_restore` select or reorder objects; `--no-owner` and
`--no-privileges` make the dump portable to another deployment.

Verify that the file is complete before relying on it:

```bash
pg_restore --list fairhour-2026-12-07-0200.dump | head
```

For a human-readable copy, use `--format=plain` and `psql` to restore instead.

### Schedule and retention

Run the dump from cron or a timer, for example nightly at 02:00, and copy it to storage on another
machine. A simple daily/weekly/monthly rotation keeps the last week, month and year:

```text
0 2 * * * cd /opt/fairhour && docker compose -f docker-compose.prod.yml exec -T postgres sh -c 'pg_dump --format=custom --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' > "backups/fairhour-$(date +\%F).dump"
```

Encrypt before it leaves the host (`age`, `gpg` or your backup tool) and restrict access to `.env`
and the backups (`chmod 600`). **Test a restore** on a spare database regularly; an unverified
backup is not a backup.

### Volume snapshots

If your provider snapshots the whole disk, the named `postgres-data` volume is included. A snapshot
is a good second line of defense, but it is tied to the host and the PostgreSQL version. Prefer a
logical `pg_dump` for upgrades and migrations.

## Restore

Restoring replaces current data, so stop the app first and take a fresh backup of the current
database if it still contains anything you might want.

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml stop app

docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < fairhour-2026-12-07-0200.dump

docker compose -f docker-compose.prod.yml start app
curl -fsS http://127.0.0.1:3000/api/health
```

`--clean --if-exists` drops the objects present in the dump before recreating them, which is what
you want when restoring over a database that already has the schema. If the dump was made with
`--format=plain`, restore it with `psql` instead:

```bash
docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < fairhour-2026-12-07-0200.sql
```

For a completely new server, create the volume and let the first start initialize PostgreSQL, then
restore into the empty database and restart the app. Keep the same `POSTGRES_USER` and
`POSTGRES_DB` that the dump expects (`fairhour` unless you changed them).

After a restore, sign in and check a recent time entry, an invoice preview and a share link. If you
restored an older dump but kept a newer `BETTER_AUTH_SECRET`, sessions still work; if you also
restored an older `.env`, expect sign-ins to be reset.
