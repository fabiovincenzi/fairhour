# Upgrades

Fairhour ships as a versioned container image. Upgrading means pointing `FAIRHOUR_IMAGE` at a new
release, pulling it and recreating the app container. The database is migrated in the same step.

Keep the release tag pinned in `.env` and keep the previous value, so rolling back is a one-line
change.

## Before you upgrade

1. Read the release notes for the new version, especially the "upgrade notes" and any new
   environment variables. Compare them with your `.env` and `.env.example`.
2. **Take a backup** ([Backups](backups.md)). Database migrations are forward-only: the reliable
   way back to the previous version is a backup taken before the upgrade.
3. Note the current tag and keep the previous image locally:

   ```bash
   docker compose -f docker-compose.prod.yml images app
   ```

4. Make sure the database volume has free disk space; a full disk during a migration is the most
   common failed upgrade.

## Upgrade

Edit `FAIRHOUR_IMAGE` in `/opt/fairhour/.env` to the new release and run:

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml pull app
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f app
curl -fsS https://time.example.com/api/health
```

What happens:

- `pull` downloads the image for your architecture (`linux/amd64` or `linux/arm64`).
- `up -d` recreates the `app` container because its image and environment changed. PostgreSQL keeps
  running; its data is in the `postgres-data` volume.
- On start the app reads `MIGRATE_ON_BOOT`. With `MIGRATE_ON_BOOT=true` it applies pending migrations
  before serving requests. The migration runner takes a PostgreSQL advisory lock, so several
  instances starting together apply each migration once.
- The health check stays `unhealthy` until the database is reachable and migrations finish; the
  reverse proxy should not route traffic to it before then.

If you run more than one app instance, upgrade them together: migrations are forward-only, so an
older instance may not understand a newer schema.

## Roll back

Because migrations are forward-only, switching the tag back is safe only when the new release did
not change the schema.

1. Stop the app.
2. Restore the backup taken before the upgrade ([Backups](backups.md)).
3. Set `FAIRHOUR_IMAGE` back to the previous tag and start the app.

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml stop app
# restore the database as described in backups.md
# edit FAIRHOUR_IMAGE back to the previous version
docker compose -f docker-compose.prod.yml up -d
```

If you only need the previous image without a database change, the local copy from the "Before you
upgrade" step makes the same `up -d` work without a network pull.

## Housekeeping

After a successful upgrade, remove the images you no longer need (keep the previous one until the
new version has run for a few days):

```bash
docker image prune
```

Do not delete the `postgres-data` volume. `docker compose down -v` and `docker volume prune` destroy
your data.
