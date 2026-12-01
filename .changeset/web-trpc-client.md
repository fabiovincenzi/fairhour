---
"@fairhour/web": minor
---

Wire the typed tRPC client into the web app: the `/api/trpc` route handler with the request
context, React Query providers, a server caller for React Server Components, localized error
toasts mapped from tRPC error codes, and a `/health` page that calls the `health` procedure from
both a server and a client component.
