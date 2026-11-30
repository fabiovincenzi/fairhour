---
"@fairhour/api": minor
---

Add the observability toolkit: OpenTelemetry API hooks (`withSpan`, trace fields for logs), a Sentry-compatible error reporter that stays off without a DSN, database-aware health checks for `GET /api/health`, and a graceful-shutdown helper. The pino logger now also redacts custom fields on serialized errors.
