# Running a public demo

The public Fairhour demo is an ordinary Fairhour instance with two differences: it is seeded with
the deterministic demo data, and it runs with `DEMO_MODE=true`. Keep it on its own host and its own
database: the nightly reset deletes every visitor account, session and record.

## What demo mode does

Set `DEMO_MODE=true` in `.env` and recreate the app container:

```dotenv
DEMO_MODE=true
```

In demo mode Fairhour:

- **Sends no email.** Magic-link messages are skipped, so SMTP is never contacted and no link can
  leave the instance. Configure [Google or GitHub OAuth](email.md#oauth-sign-in-optional) if
  visitors should sign in; passkey management is disabled too.
- **Disables destructive settings.** Account deletion, API token changes, webhook changes and
  passkey management are refused by the API with a `FORBIDDEN` error. Editing normal workspace data
  (clients, projects, time entries, invoices) still works and is wiped by the next reset.
- **Keeps the rest of the app unchanged.** Exports, reports and normal workspace operations behave
  as on a real instance. Demo mode is not an access-control feature: do not use it as a substitute
  for authentication or as a read-only sandbox for sensitive data.

Invalid values other than `true` or `false` stop the app at startup, like `MIGRATE_ON_BOOT`.

## Seed data

The seed writes three workspaces with tax profiles, clients in several currencies, projects,
budgets, expenses and months of time entries:

| Workspace                    | Tax profile          |
| ---------------------------- | -------------------- |
| `demo-giulia-bianchi-design` | Italy, forfettario   |
| `demo-marco-rossi-sviluppo`  | Italy, ordinario     |
| `demo-alex-carter-studio`    | UK, generic VAT pack |

`pnpm db:seed` is deterministic and idempotent: every row has a stable id, so running it again
changes nothing. It is safe for local development on its own.

## Reset nightly

`resetDemoData` empties every application table (leaving migrations untouched) and writes the demo
seed again. It refuses to run unless `DEMO_MODE=true`, so pointing it at a real database stops
instead of deleting production data. Run it once by hand, then schedule it:

```bash
# From a checkout of the repository with its .env pointing at the demo database.
DEMO_MODE=true pnpm --filter @fairhour/db db:seed:reset
```

The checkout must reach the demo PostgreSQL. With the production compose file the database is only
on the internal Docker network; add a loopback-only override such as
`docker-compose.demo.override.yml` on the demo host if the reset runs from the host:

```yaml
services:
  postgres:
    ports:
      - "127.0.0.1:5432:5432"
```

Point `DATABASE_URL` in the checkout's `.env` at that address (with the demo `POSTGRES_PASSWORD`),
and keep the same `.env` out of version control. A cron entry that resets at 04:00 UTC every night
looks like:

```text
0 4 * * * cd /opt/fairhour-src && DEMO_MODE=true pnpm --filter @fairhour/db db:seed:reset >> /var/log/fairhour-demo-reset.log 2>&1
```

Reset also deletes every session: visitors sign in again after the reset. If you run more than one
app instance, they all use the same database, so a single cron job is enough.

## Checklist for the demo host

- A separate server or database, with a clearly visible "Public demo — data resets nightly" label
  and a link to the repository and documentation.
- `DEMO_MODE=true` in `.env` on the app container, and in the environment of the reset job.
- `APP_URL` set to the public `https://` demo URL; no SMTP settings, or SMTP left unreachable.
- OAuth configured if visitors need to sign in, or no public sign-in path at all.
- A tested reset job: after a manual run, check that a visitor account created yesterday is gone
  and the three demo workspaces are back.
- Monitoring for the app health endpoint and the reset log; a failed reset should be visible.

For the surrounding deployment steps see [Installing Fairhour](installation.md),
[Reverse proxy](reverse-proxy.md) and the [environment reference](environment.md).
