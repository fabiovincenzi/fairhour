---
title: Self-hosting
description: How to run your own Fairhour instance with Docker Compose.
sidebar:
  label: Overview
  order: 1
---

Fairhour is built to be run by you. A production instance is **one container plus PostgreSQL 16**,
with no dependency on a hosting vendor, and no data leaves your instance unless you configure it:
error reporting (a Sentry-compatible DSN) and tracing (an OpenTelemetry endpoint) stay off while
their variables are empty.

## What you need

- A machine with **Docker** and the Compose plugin.
- A **domain name** and a **reverse proxy** that terminates TLS (Caddy, Traefik or nginx; the guide
  has a working example for each).
- An **SMTP server**, which sends the sign-in links.
- Optionally, a Google or GitHub OAuth app if you want those sign-in options.

## Install at a glance

```bash
mkdir -p /opt/fairhour && cd /opt/fairhour
curl -fsSLO https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/docker-compose.prod.yml
curl -fsSL https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/.env.example -o .env
chmod 600 .env
# edit .env: APP_URL, BETTER_AUTH_SECRET, SHARE_LINK_SECRET, FAIRHOUR_IMAGE, SMTP_*, POSTGRES_PASSWORD
docker compose -f docker-compose.prod.yml up -d
curl -fsS http://127.0.0.1:3000/api/health
```

The image is published to the GitHub Container Registry as
`ghcr.io/fabiovincenzi/fairhour` for `linux/amd64` and `linux/arm64`. It is built in several stages,
runs as a non-root user, and carries an SBOM and build provenance. Pin a release tag in
`FAIRHOUR_IMAGE` instead of `latest`, and set `MIGRATE_ON_BOOT=true` so database migrations run
when the server starts (the runner serializes instances).

The full walkthrough, including the secrets and the first sign-in, is
[Installing Fairhour](/fairhour/self-hosting/installation/).

## Configuration

Every setting is an environment variable. The
[environment variable reference](/fairhour/self-hosting/environment-variables/) lists all of them
with their defaults; it is generated from `.env.example`, so it is always current. The
[environment reference](/fairhour/self-hosting/environment/) documents the compose and runtime
variables as well. The ones you must set for a real instance:

| Variable                              | What to set                                                          |
| ------------------------------------- | -------------------------------------------------------------------- |
| `APP_URL`                             | The public `https://` URL of your instance, without a trailing slash |
| `DATABASE_URL`                        | The connection string of your PostgreSQL 16 database                 |
| `BETTER_AUTH_SECRET`                  | A long random secret: generate one with `openssl rand -base64 32`    |
| `SHARE_LINK_SECRET`                   | A second random secret, for signed report links                      |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Your mail server, so that sign-in links reach people                 |

The production compose file connects the app to the `postgres` service, so `DATABASE_URL` inside the
container is built from `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB`. Keep the secrets
stable: changing `BETTER_AUTH_SECRET` signs everybody out, and changing `SHARE_LINK_SECRET`
invalidates every share link.

## The guide

| Page                                                        | Covers                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| [Installing Fairhour](/fairhour/self-hosting/installation/) | Prerequisites, configuration, first start and first sign-in |
| [Reverse proxy](/fairhour/self-hosting/reverse-proxy/)      | Caddy, Traefik and nginx examples with TLS                  |
| [Email](/fairhour/self-hosting/email/)                      | SMTP, deliverability, Google and GitHub sign-in             |
| [Backups](/fairhour/self-hosting/backups/)                  | Database dumps, off-host storage and a tested restore       |
| [Upgrades](/fairhour/self-hosting/upgrades/)                | New releases, migrations and rolling back                   |
| [Troubleshooting](/fairhour/self-hosting/troubleshooting/)  | Logs, 502s, unhealthy containers, sign-in mail and secrets  |
| [Public demo](/fairhour/self-hosting/demo/)                 | Demo mode, seeded data and a nightly reset                  |

## Keeping it safe

- Keep the image up to date and pin the tag you run ([Upgrades](/fairhour/self-hosting/upgrades/)).
- Set strong secrets and never reuse the placeholders from `.env.example`.
- Run behind TLS, and restrict access to the database ([Reverse proxy](/fairhour/self-hosting/reverse-proxy/)).
- Back up the database and `.env` regularly, and test a restore ([Backups](/fairhour/self-hosting/backups/)).
- Report vulnerabilities privately, as described in the
  [security policy](/fairhour/contributing/security/).

## Running a modified version

Fairhour's web app is licensed under the AGPL-3.0. If you run a **modified** version for other
people, they must be able to get the source of your version. The app links to its source code;
point `SOURCE_CODE_URL` at your own repository. See the [license summary](/fairhour/license/).
