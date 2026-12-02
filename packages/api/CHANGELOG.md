# @fairhour/api

## 0.1.0

### Minor Changes

- [#183](https://github.com/fabiovincenzi/fairhour/pull/183) [`b618d93`](https://github.com/fabiovincenzi/fairhour/commit/b618d9330e063dac99bc49c894a0fb44d08c1f70) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the observability toolkit: OpenTelemetry API hooks (`withSpan`, trace fields for logs), a Sentry-compatible error reporter that stays off without a DSN, database-aware health checks for `GET /api/health`, and a graceful-shutdown helper. The pino logger now also redacts custom fields on serialized errors.

- [#162](https://github.com/fabiovincenzi/fairhour/pull/162) [`3f8e6a4`](https://github.com/fabiovincenzi/fairhour/commit/3f8e6a4cc67a7ab924fadadab455607b480b5f2a) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the API scaffold: the tRPC root, request context and procedure builders, mapping of domain errors to tRPC errors, a pino logger that redacts secrets and personal data, and the environment schema.

- [#206](https://github.com/fabiovincenzi/fairhour/pull/206) [`2eec625`](https://github.com/fabiovincenzi/fairhour/commit/2eec625aad21acd11ed3c82a21495697ce33148c) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the authentication layer built on Better Auth: magic-link sign-in with a configurable SMTP sender, Google and GitHub OAuth (enabled only when their credentials are set), database-backed sessions through the Drizzle adapter, and the `SessionResolver` implementation. The auth environment schema rejects `.env.example` placeholders and short secrets in production.

### Patch Changes

- Updated dependencies [[`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`616cbf7`](https://github.com/fabiovincenzi/fairhour/commit/616cbf7d72249648ecb0b3e3d5c32309595098a2), [`87b0a3f`](https://github.com/fabiovincenzi/fairhour/commit/87b0a3f6724cf8bad13de24c9e777f3f35b18845), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae), [`b3ea6b9`](https://github.com/fabiovincenzi/fairhour/commit/b3ea6b92a6c5624b185cc35429aa5fd3e5ea5034), [`345b337`](https://github.com/fabiovincenzi/fairhour/commit/345b337701a519c2d120d9b346c65a16d0e99e65)]:
  - @fairhour/core@0.2.0
  - @fairhour/tax-pack-it@0.2.0
  - @fairhour/tax-core@0.2.0
  - @fairhour/tax-pack-generic@0.1.2
