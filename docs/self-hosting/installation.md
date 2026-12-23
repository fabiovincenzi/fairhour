# Installing Fairhour

This page takes you from an empty server to a running Fairhour instance. The result is one
application container plus PostgreSQL 16, described by `docker-compose.prod.yml`.

If something does not work, start with [Troubleshooting](troubleshooting.md).

## What you need

- A Linux server (or any machine with Docker) with **Docker Engine** and the **Compose plugin**
  (`docker compose version` must work).
- About **1 vCPU, 1 GB of RAM and 10 GB of disk** for a small team; add disk as time entries and
  invoices accumulate. The database is the only stateful part.
- A **domain name** that points at the server, and a reverse proxy that terminates TLS. You can
  use Caddy, Traefik or nginx; [Reverse proxy](reverse-proxy.md) has a working example for each.
- An **SMTP server**: Fairhour signs people in with magic links, so email must be delivered.
  [Email](email.md) explains the variables and deliverability.
- Outbound HTTPS to pull the image from `ghcr.io` and, if you use them, to reach Google/GitHub
  OAuth and your observability endpoints.

## 1. Get the deployment files

Create a directory that will hold the compose file and the secrets, and download both files from
the repository:

```bash
sudo mkdir -p /opt/fairhour
sudo chown "$USER" /opt/fairhour
cd /opt/fairhour
curl -fsSLO https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/docker-compose.prod.yml
curl -fsSL https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/.env.example -o .env
chmod 600 .env
```

The compose file is small and changes rarely. The image is what you upgrade, so pin it to a release
tag instead of `latest` (see [Upgrades](upgrades.md)).

## 2. Configure the instance

Open `.env` and set, at least:

```dotenv
# Public URL, without a trailing slash. Emails, OAuth callbacks and cookies use it.
APP_URL=https://time.example.com

# Two independent secrets. Generate each one with `openssl rand -base64 32`.
BETTER_AUTH_SECRET=replace-with-a-real-secret
SHARE_LINK_SECRET=replace-with-another-real-secret

# Pin a released image tag instead of `latest`.
FAIRHOUR_IMAGE=ghcr.io/fabiovincenzi/fairhour:0.8.0

# Apply pending database migrations when the app starts.
MIGRATE_ON_BOOT=true

# Only the reverse proxy on this machine should reach the app. Without the
# `127.0.0.1:` prefix the port is published on every interface.
APP_PORT=127.0.0.1:3000

# Database password. The user and database default to `fairhour`.
POSTGRES_PASSWORD=replace-with-a-long-random-password

# Outgoing email (magic-link sign-in).
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=fairhour
SMTP_PASSWORD=replace-with-the-smtp-password
SMTP_FROM="Fairhour <no-reply@example.com>"
```

Notes:

- `FAIRHOUR_IMAGE`, `APP_PORT` and `POSTGRES_*` are compose variables and are not listed in
  `.env.example`; add them by hand. The [environment reference](environment.md) documents every
  variable with its default.
- Never keep the `replace-me-…` placeholders from `.env.example`: production rejects a
  `BETTER_AUTH_SECRET` shorter than 32 characters, and any placeholder secret makes the container
  fail at startup.
- `BETTER_AUTH_SECRET` signs sessions: changing it signs everybody out. `SHARE_LINK_SECRET` signs
  read-only report links: changing it invalidates every existing link.
- Leave `SMTP_USER` and `SMTP_PASSWORD` empty only for a relay that needs no authentication.
- Google and GitHub sign-in are optional and stay off while their client id/secret are empty. Their
  callback URLs are `${APP_URL}/api/auth/callback/google` and `…/github`.
- Error reporting and tracing stay off while `SENTRY_DSN` and `OTEL_EXPORTER_OTLP_ENDPOINT` are
  empty. With them empty, no data leaves your server.

## 3. Start it

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
```

Wait until both services report `healthy`. The app applies pending migrations on start when
`MIGRATE_ON_BOOT=true`; the migration runner takes an advisory lock, so starting several instances
at once is safe.

Check the app from the server:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

The response is JSON: `200` with `"status":"ok"` when the database is reachable, `503` otherwise.
The same endpoint backs the container health check, so keep it reachable from the proxy but you do
not need to expose it publicly.

## 4. Put TLS in front

Do not serve Fairhour over plain HTTP on the internet: session cookies, magic links and OAuth
callbacks assume the `https://` URL in `APP_URL`. Set up one of the proxies in
[Reverse proxy](reverse-proxy.md), point it at `127.0.0.1:3000` (or the `APP_PORT` you chose), and
confirm that `https://time.example.com/api/health` answers.

## 5. First sign-in

Open `https://time.example.com`, enter your email address and follow the magic link. The first
sign-in creates a personal workspace. If the email does not arrive, read
[Email](email.md) and [Troubleshooting](troubleshooting.md).

## Next steps

- [Reverse proxy](reverse-proxy.md): Caddy, Traefik and nginx examples.
- [Email](email.md): SMTP, deliverability and OAuth sign-in.
- [Backups](backups.md): a tested backup and restore procedure.
- [Upgrades](upgrades.md): move to a new release and roll back safely.
- [Troubleshooting](troubleshooting.md): what to check when something fails.
- [Environment reference](environment.md): every variable, with defaults and examples.
