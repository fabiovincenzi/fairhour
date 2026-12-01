# Environment reference

Fairhour is configured entirely through environment variables. Copy the repository's
[`.env.example`](https://github.com/fabiovincenzi/fairhour/blob/main/.env.example) to `.env` next
to `docker-compose.prod.yml`, then replace the values you need:

```bash
cp .env.example .env
# edit .env, then:
docker compose -f docker-compose.prod.yml up -d
```

The tables below list every variable Fairhour reads, with the default used by the development
files and an example for a real deployment. Values that are empty or unset leave the matching
feature off. Placeholders such as `replace-me-…` are not secrets: generate real ones with
`openssl rand -base64 32` and keep them stable.

The production compose file always connects the app to the `postgres` service, so
`DATABASE_URL` inside the container is built from `POSTGRES_USER`, `POSTGRES_PASSWORD` and
`POSTGRES_DB` (the value in `.env` is ignored there). Use the `POSTGRES_*` variables on this page
to configure the database.

## Core

| Variable          | Default                 | Example                               | Description                                                                                            |
| ----------------- | ----------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `APP_URL`         | `http://localhost:3000` | `https://time.example.com`            | Public base URL of the web app, without a trailing slash. Used in emails, OAuth callbacks and cookies. |
| `LOG_LEVEL`       | `debug`                 | `info`                                | Pino log level: `trace`, `debug`, `info`, `warn`, `error`, `fatal` or `silent`.                        |
| `DEMO_MODE`       | `false`                 | `false`                               | Public demo mode: disables destructive settings and outgoing email.                                    |
| `SOURCE_CODE_URL` | _empty_                 | `https://github.com/example/fairhour` | Source code of the running version, shown in the footer and about dialog (AGPL-3.0 section 13).        |

## Database

| Variable             | Default                                                     | Example                                                     | Description                                                                                                     |
| -------------------- | ----------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | `postgres://fairhour:fairhour@localhost:5432/fairhour`      | `postgres://fairhour:change-me@postgres:5432/fairhour`      | PostgreSQL 16 connection string of the application database. Set by the production compose file.                |
| `TEST_DATABASE_URL`  | `postgres://fairhour:fairhour@localhost:5432/fairhour_test` | `postgres://fairhour:fairhour@localhost:5432/fairhour_test` | Database used by `pnpm test:integration`; never point it at real data. Falls back to `DATABASE_URL`.            |
| `MIGRATE_ON_BOOT`    | `false`                                                     | `true`                                                      | Apply pending migrations when the server starts. Recommended for self-hosting; the runner serializes instances. |
| `DATABASE_POOL_SIZE` | `10`                                                        | `20`                                                        | Maximum number of PostgreSQL connections opened by one app instance.                                            |

## Authentication (Better Auth)

| Variable               | Default                                                | Example                                     | Description                                                                             |
| ---------------------- | ------------------------------------------------------ | ------------------------------------------- | --------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`   | `replace-me-with-the-output-of-openssl-rand-base64-32` | `openssl rand -base64 32` output            | Secret that signs sessions and tokens. Changing it signs everybody out.                 |
| `GOOGLE_CLIENT_ID`     | _empty_                                                | `1234567890-abc.apps.googleusercontent.com` | Google OAuth client ID. Google sign-in is enabled only when both Google values are set. |
| `GOOGLE_CLIENT_SECRET` | _empty_                                                | `GOCSPX-example-secret`                     | Google OAuth client secret. Callback URL: `${APP_URL}/api/auth/callback/google`.        |
| `GITHUB_CLIENT_ID`     | _empty_                                                | `Iv1.0123456789abcdef`                      | GitHub OAuth client ID. GitHub sign-in is enabled only when both GitHub values are set. |
| `GITHUB_CLIENT_SECRET` | _empty_                                                | `0123456789abcdef0123456789abcdef01234567`  | GitHub OAuth client secret. Callback URL: `${APP_URL}/api/auth/callback/github`.        |

## Email (SMTP)

| Variable        | Default                                    | Example                             | Description                                                                                    |
| --------------- | ------------------------------------------ | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| `SMTP_HOST`     | `localhost`                                | `smtp.example.com`                  | SMTP server for magic sign-in links and account notifications.                                 |
| `SMTP_PORT`     | `1025`                                     | `587`                               | SMTP port. Use `465` for implicit TLS when your provider requires it.                          |
| `SMTP_USER`     | _empty_                                    | `fairhour`                          | SMTP username. Leave empty for servers without authentication, such as Mailpit in development. |
| `SMTP_PASSWORD` | _empty_                                    | `smtp-password`                     | SMTP password. Leave empty for servers without authentication.                                 |
| `SMTP_FROM`     | `"Fairhour <no-reply@fairhour.localhost>"` | `"Fairhour <no-reply@example.com>"` | From header of outgoing email.                                                                 |

## Rate limiting

| Variable                         | Default  | Example    | Description                                                              |
| -------------------------------- | -------- | ---------- | ------------------------------------------------------------------------ |
| `RATE_LIMIT_AUTH_MAX`            | `10`     | `10`       | Requests allowed per window, per client, on sign-in and token endpoints. |
| `RATE_LIMIT_AUTH_WINDOW_SECONDS` | `60`     | `60`       | Length of the authentication rate-limit window in seconds.               |
| `RATE_LIMIT_API_MAX`             | `300`    | `300`      | Requests allowed per window, per API token, on the public REST API.      |
| `RATE_LIMIT_API_WINDOW_SECONDS`  | `60`     | `60`       | Length of the public API rate-limit window in seconds.                   |
| `RATE_LIMIT_STORE`               | `memory` | `postgres` | Where counters live: `memory` for one instance, `postgres` for several.  |

## Reports

| Variable            | Default                                                | Example                          | Description                                                                                    |
| ------------------- | ------------------------------------------------------ | -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `SHARE_LINK_SECRET` | `replace-me-with-the-output-of-openssl-rand-base64-32` | `openssl rand -base64 32` output | Secret that signs read-only report share links (HMAC). Changing it invalidates existing links. |

## Observability (all optional, off when empty)

| Variable                      | Default        | Example                                | Description                                                                          |
| ----------------------------- | -------------- | -------------------------------------- | ------------------------------------------------------------------------------------ |
| `SENTRY_DSN`                  | _empty_        | `https://public@o0.ingest.sentry.io/0` | Sentry-compatible DSN for error reporting. Nothing is sent while it is empty.        |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | _empty_        | `http://otel-collector:4318`           | OpenTelemetry collector endpoint (OTLP over HTTP). Tracing is off while it is empty. |
| `OTEL_SERVICE_NAME`           | `fairhour-web` | `fairhour-prod`                        | Service name attached to OpenTelemetry spans.                                        |

## Deployment and runtime

These variables configure the production container and the compose file itself.

| Variable            | Default                                 | Example                                | Description                                                              |
| ------------------- | --------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------ |
| `FAIRHOUR_IMAGE`    | `ghcr.io/fabiovincenzi/fairhour:latest` | `ghcr.io/fabiovincenzi/fairhour:0.8.0` | App image to run. Pin a release tag in production instead of `latest`.   |
| `APP_PORT`          | `3000`                                  | `8080`                                 | Host port published for the app; the container always listens on `3000`. |
| `POSTGRES_USER`     | `fairhour`                              | `fairhour`                             | PostgreSQL user created in the database volume.                          |
| `POSTGRES_PASSWORD` | `fairhour`                              | `change-me-to-a-long-random-password`  | PostgreSQL password. Change the default before exposing the instance.    |
| `POSTGRES_DB`       | `fairhour`                              | `fairhour`                             | PostgreSQL database used by the app.                                     |
| `NODE_ENV`          | `development`                           | `production`                           | Node environment. The production image sets `production`.                |
| `PORT`              | `3000`                                  | `3000`                                 | Port the Next.js server listens on inside the container.                 |
| `HOSTNAME`          | `0.0.0.0`                               | `0.0.0.0`                              | Interface the Next.js server binds to inside the container.              |

## Build-tool telemetry (optional)

| Variable                   | Default | Example | Description                                                        |
| -------------------------- | ------- | ------- | ------------------------------------------------------------------ |
| `TURBO_TELEMETRY_DISABLED` | _empty_ | `1`     | Opt out of Turborepo's anonymous build telemetry.                  |
| `NEXT_TELEMETRY_DISABLED`  | _empty_ | `1`     | Opt out of Next.js anonymous build telemetry. The image sets it.   |
| `ASTRO_TELEMETRY_DISABLED` | _empty_ | `1`     | Opt out of Astro's anonymous build telemetry (documentation site). |
