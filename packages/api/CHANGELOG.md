# @fairhour/api

## 0.1.0

### Minor Changes

- [#213](https://github.com/fabiovincenzi/fairhour/pull/213) [`9409b6a`](https://github.com/fabiovincenzi/fairhour/commit/9409b6a414410469ea49742c323d54a929343628) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the clients, projects, tasks and tags tRPC routers over the workspace repositories: list with the archived filter, get, create, update, archive, restore and delete, with exported zod input and output schemas whose money and decimal values travel as exact JSON strings. Every procedure enforces the workspace role matrix, repository failures map to their HTTP status, and the context now carries the request database.

- [#183](https://github.com/fabiovincenzi/fairhour/pull/183) [`b618d93`](https://github.com/fabiovincenzi/fairhour/commit/b618d9330e063dac99bc49c894a0fb44d08c1f70) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the observability toolkit: OpenTelemetry API hooks (`withSpan`, trace fields for logs), a Sentry-compatible error reporter that stays off without a DSN, database-aware health checks for `GET /api/health`, and a graceful-shutdown helper. The pino logger now also redacts custom fields on serialized errors.

- [#226](https://github.com/fabiovincenzi/fairhour/pull/226) [`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add outgoing webhooks: workspace managers can register HTTPS endpoints for time-entry and invoice events, receive a one-time HMAC signing secret and inspect the delivery log. Deliveries carry a timestamped signature with replay protection, retry with exponential backoff, and refuse private network targets. The delivery secret is encrypted at rest.

- [#225](https://github.com/fabiovincenzi/fairhour/pull/225) [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add personal access tokens: users create scoped tokens (read, write) with an optional expiry, see the secret once, and revoke them later. Only a SHA-256 hash and a display prefix are stored, authentication records the last-used time, and tokens stay personal to their creator and workspace. The API-token settings page lists and manages the tokens.

- [#217](https://github.com/fabiovincenzi/fairhour/pull/217) [`c181d98`](https://github.com/fabiovincenzi/fairhour/commit/c181d9846612bae4164d6a99fbff072ce70fd1e3) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the versioned public REST API: `/api/v1` resources for clients, projects, tasks and time entries with cursor pagination, RFC 9457 `problem+json` errors, and an OpenAPI 3.1 document generated from the zod schemas and served at `/api/v1/openapi.json`. The API also groups tracked time into reports and computes invoice results with the installed tax packs, without exposing tenant data across workspaces.

- [#162](https://github.com/fabiovincenzi/fairhour/pull/162) [`3f8e6a4`](https://github.com/fabiovincenzi/fairhour/commit/3f8e6a4cc67a7ab924fadadab455607b480b5f2a) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the API scaffold: the tRPC root, request context and procedure builders, mapping of domain errors to tRPC errors, a pino logger that redacts secrets and personal data, and the environment schema.

- [#206](https://github.com/fabiovincenzi/fairhour/pull/206) [`2eec625`](https://github.com/fabiovincenzi/fairhour/commit/2eec625aad21acd11ed3c82a21495697ce33148c) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the authentication layer built on Better Auth: magic-link sign-in with a configurable SMTP sender, Google and GitHub OAuth (enabled only when their credentials are set), database-backed sessions through the Drizzle adapter, and the `SessionResolver` implementation. The auth environment schema rejects `.env.example` placeholders and short secrets in production.

- [#212](https://github.com/fabiovincenzi/fairhour/pull/212) [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add passkeys (WebAuthn) through Better Auth's passkey plugin: users can register, list and remove passkeys in account settings and sign in without email on supported browsers. The database gains a `passkeys` table with its migration.

### Patch Changes

- Updated dependencies [[`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1), [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28), [`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`b3776ed`](https://github.com/fabiovincenzi/fairhour/commit/b3776ed95927dec27fc0bf0a153d5e30db7c96f8), [`ea066da`](https://github.com/fabiovincenzi/fairhour/commit/ea066da87d37a4a0a6151c9e1ddca83a724619fb), [`151df97`](https://github.com/fabiovincenzi/fairhour/commit/151df97da4228b6f01f7f16435b56dbc54c12605), [`616cbf7`](https://github.com/fabiovincenzi/fairhour/commit/616cbf7d72249648ecb0b3e3d5c32309595098a2), [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be), [`87b0a3f`](https://github.com/fabiovincenzi/fairhour/commit/87b0a3f6724cf8bad13de24c9e777f3f35b18845), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae), [`b3ea6b9`](https://github.com/fabiovincenzi/fairhour/commit/b3ea6b92a6c5624b185cc35429aa5fd3e5ea5034), [`345b337`](https://github.com/fabiovincenzi/fairhour/commit/345b337701a519c2d120d9b346c65a16d0e99e65)]:
  - @fairhour/db@0.1.0
  - @fairhour/core@0.2.0
  - @fairhour/tax-pack-it@0.2.0
  - @fairhour/tax-core@0.2.0
  - @fairhour/tax-pack-generic@0.1.2
