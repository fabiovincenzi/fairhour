---
"@fairhour/api": minor
---

Add the versioned public REST API: `/api/v1` resources for clients, projects, tasks and time entries with cursor pagination, RFC 9457 `problem+json` errors, and an OpenAPI 3.1 document generated from the zod schemas and served at `/api/v1/openapi.json`. The API also groups tracked time into reports and computes invoice results with the installed tax packs, without exposing tenant data across workspaces.
