# Troubleshooting

Start with the state of the two containers and the app logs. Most problems are a bad environment
variable or a proxy that cannot reach the app.

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=200 app
docker compose -f docker-compose.prod.yml logs --tail=100 postgres
curl -i http://127.0.0.1:3000/api/health
```

`docker compose ps` shows `healthy` only when the container health check passes. `/api/health`
returns `200` with `"status":"ok"` when the database answers, and `503` with the failing check
otherwise.

## The app container restarts or never becomes healthy

- **Environment validation failed.** The process refuses to start with a clear message that names
  the variable. Common causes: `APP_URL` is not an absolute `http(s)` URL; `BETTER_AUTH_SECRET` is
  missing, still a `replace-me-…` placeholder or shorter than 32 characters in production;
  `DATABASE_URL` is not a `postgres://` URL; `MIGRATE_ON_BOOT` is neither `true` nor `false`.
- **The migration failed.** Check the app logs for the failing SQL. The transaction is rolled back
  and the container keeps retrying: restore the pre-upgrade backup and go back to the previous
  image ([Upgrades](upgrades.md)).
- **The port is already in use.** Another process (or an older container) owns `APP_PORT`. Stop it
  or choose another host port.
- **The read-only filesystem.** The production container runs read-only except for `/tmp`. Do not
  add a volume that expects writes elsewhere; Next.js writes its cache under `/tmp`.
- **The database is not ready.** The app waits for the `postgres` health check; if PostgreSQL keeps
  restarting, read its logs and check disk space and the volume owner.

## `502 Bad Gateway` or `504 Gateway Timeout` from the proxy

- The proxy points at the wrong address. From the proxy's point of view the app is on
  `127.0.0.1:3000` only when the proxy runs on the host (or with host networking). A containerized
  proxy needs `host.docker.internal` or a shared Docker network; see [Reverse proxy](reverse-proxy.md).
- The `APP_PORT` in `.env` does not match the `proxy_pass`/`url` in the proxy.
- The app is not healthy yet (for example during migrations). Wait, then retry.
- The proxy does not forward `Host`, `X-Forwarded-Proto` or the WebSocket upgrade headers. Compare
  your configuration with the examples.

## Health returns `503`

The JSON body names the failing check, usually `database`.

- PostgreSQL is down or still starting: `docker compose -f docker-compose.prod.yml logs postgres`.
- The password is wrong. `POSTGRES_PASSWORD` is only used when the volume is **first** created;
  changing it in `.env` later does not change the role password. Update the role instead, then
  recreate the app:

  ```bash
  docker compose -f docker-compose.prod.yml exec postgres \
    sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "ALTER USER \"$POSTGRES_USER\" WITH PASSWORD '\''new-password'\'';"'
  ```

  Then set the same value in `POSTGRES_PASSWORD` and run `docker compose -f docker-compose.prod.yml up -d --force-recreate app`.

- The disk is full. Free space; PostgreSQL and migrations both need room to write.
- The database was never migrated: set `MIGRATE_ON_BOOT=true` and restart, or check the app logs for
  a migration error.

## Sign-in email never arrives

See [Email](email.md). The short list: wrong `SMTP_HOST`/`SMTP_PORT`, a provider that requires
authentication but `SMTP_USER`/`SMTP_PASSWORD` are empty, a sender (`SMTP_FROM`) whose domain is not
authenticated (landing in spam), or a wrong `APP_URL` producing a broken link. The app logs the SMTP
error when sending fails. Check spam before changing anything.

## The magic link or OAuth callback goes to the wrong host

`APP_URL` must be the public `https://` URL without a trailing slash. After changing it, recreate the
app:

```bash
docker compose -f docker-compose.prod.yml up -d --force-recreate app
```

For OAuth, the callback URL registered with the provider must match exactly:
`${APP_URL}/api/auth/callback/google` or `…/github`, including the scheme.

## Everybody was signed out, or share links stopped working

`BETTER_AUTH_SECRET` signs sessions and `SHARE_LINK_SECRET` signs share links. Changing either
invalidates what it signed. Restore the previous value from your `.env` backup. If the values were
lost, users must sign in again and existing share links must be regenerated.

## Rate limits behave differently with several instances

`RATE_LIMIT_STORE=memory` keeps counters in each process, which is correct for one instance. With
several app containers behind the proxy, set `RATE_LIMIT_STORE=postgres` so the instances share the
counters.

## Still stuck

- Check the [environment reference](environment.md) for the variable you changed.
- Search the [issues](https://github.com/fabiovincenzi/fairhour/issues) and ask in
  [discussions](https://github.com/fabiovincenzi/fairhour/discussions).
- For a security problem, follow the [security policy](../../SECURITY.md) and report it privately,
  never in a public issue.

When you ask for help, include the Fairhour version (`FAIRHOUR_IMAGE`), the output of
`docker compose ps`, the health response and the relevant log lines. Remove the contents of `.env`,
secrets, email addresses and any tenant data first.
