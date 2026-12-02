---
"@fairhour/api": minor
---

Add the authentication layer built on Better Auth: magic-link sign-in with a configurable SMTP sender, Google and GitHub OAuth (enabled only when their credentials are set), database-backed sessions through the Drizzle adapter, and the `SessionResolver` implementation. The auth environment schema rejects `.env.example` placeholders and short secrets in production.
