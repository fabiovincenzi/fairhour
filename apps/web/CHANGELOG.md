# @fairhour/web

## 0.1.0

### Minor Changes

- [#226](https://github.com/fabiovincenzi/fairhour/pull/226) [`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add outgoing webhooks: workspace managers can register HTTPS endpoints for time-entry and invoice events, receive a one-time HMAC signing secret and inspect the delivery log. Deliveries carry a timestamped signature with replay protection, retry with exponential backoff, and refuse private network targets. The delivery secret is encrypted at rest.

- [#225](https://github.com/fabiovincenzi/fairhour/pull/225) [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add personal access tokens: users create scoped tokens (read, write) with an optional expiry, see the secret once, and revoke them later. Only a SHA-256 hash and a display prefix are stored, authentication records the last-used time, and tokens stay personal to their creator and workspace. The API-token settings page lists and manages the tokens.

- [#253](https://github.com/fabiovincenzi/fairhour/pull/253) [`cf4017b`](https://github.com/fabiovincenzi/fairhour/commit/cf4017bccb7386a257f989421d770c637349d86c) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the report charts: hours over time, revenue by client, effective rate and budget burn. Every chart uses Recharts with a theme-aware, contrast-checked palette and an accessible table view showing the exact same data and amounts.

- [#245](https://github.com/fabiovincenzi/fairhour/pull/245) [`e1b1133`](https://github.com/fabiovincenzi/fairhour/commit/e1b11336c83dd6ed6ac522ef87c0fa09bba42aaf) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add public demo mode (`DEMO_MODE=true`): outgoing magic-link email is skipped, account deletion, API token, webhook and passkey settings are disabled, and a guarded demo reset wipes every application table before restoring the deterministic demo seed.

- [#212](https://github.com/fabiovincenzi/fairhour/pull/212) [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add passkeys (WebAuthn) through Better Auth's passkey plugin: users can register, list and remove passkeys in account settings and sign in without email on supported browsers. The database gains a `passkeys` table with its migration.

- [#255](https://github.com/fabiovincenzi/fairhour/pull/255) [`055472b`](https://github.com/fabiovincenzi/fairhour/commit/055472b754f948756b8a72d80c034152b234e733) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add PDF timesheet and CSV downloads to the reports page. An authenticated `/api/reports/export` route applies the active report filters and the account's time zone, renders the filtered entries with `@fairhour/pdf` or `@fairhour/core` CSV, and returns an attachment named for the report period.

- [#254](https://github.com/fabiovincenzi/fairhour/pull/254) [`8e6e3b8`](https://github.com/fabiovincenzi/fairhour/commit/8e6e3b81a3358bbd1e41fd7ed56146e54289e219) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add signed, expiring and revocable read-only report share links. Share links store only the SHA-256 hash of an HMAC-signed token, expose a `shareLinks` tRPC router to create, list, revoke and publicly resolve reports, and serve the read-only report at `/share/[token]`. Tampered, expired and revoked links are rejected, access updates `last_accessed_at` only for valid links, and the public view returns only the stored report filters and grouped report data.

- [#192](https://github.com/fabiovincenzi/fairhour/pull/192) [`1e1ee2f`](https://github.com/fabiovincenzi/fairhour/commit/1e1ee2f3d5c0a1b757dcbb977c0c12a379bf71b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the "Source code" link required by AGPL-3.0 section 13: a footer link and about dialog that
  default to the upstream repository at the running version and can be overridden with
  `SOURCE_CODE_URL`.

- [#177](https://github.com/fabiovincenzi/fairhour/pull/177) [`c65936d`](https://github.com/fabiovincenzi/fairhour/commit/c65936d47675565785727cda309af50cd237fa0f) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add `@fairhour/web`, the Next.js app shell: a sidebar on desktop and a bottom bar on mobile, the
  light/dark/system theme, next-intl with English and Italian messages, remembered locale and time
  zone preferences, locale-aware number and date formatting, an installable PWA manifest with icons,
  an offline fallback page, and Playwright smoke tests with axe on desktop and mobile.

- [#221](https://github.com/fabiovincenzi/fairhour/pull/221) [`a44d075`](https://github.com/fabiovincenzi/fairhour/commit/a44d075c0870781140c3813ba95977ab0fc55382) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add a French (`fr`) translation of the web app and register it in the language switcher, following French typography with non-breaking spaces before `:` `?` `!`.

- [#215](https://github.com/fabiovincenzi/fairhour/pull/215) [`1acbaf8`](https://github.com/fabiovincenzi/fairhour/commit/1acbaf86555cbc57163d266f1ecfe1c8f98c59b5) Thanks [@Dokaxz](https://github.com/Dokaxz)! - Add Brazilian Portuguese (pt-BR) as an interface language: a full `pt-BR.json` message catalog, the new
  locale in the web i18n config, and `pt-BR` accepted in the user profile locale.

- [#190](https://github.com/fabiovincenzi/fairhour/pull/190) [`ec42292`](https://github.com/fabiovincenzi/fairhour/commit/ec422928161f89f67a3a60a26260af3378b2aa22) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add strict security headers: a nonce-based Content Security Policy with `frame-ancestors 'none'`, HSTS, `X-Frame-Options`, a referrer policy, a permissions policy and the related hardening headers on every response.

- [#222](https://github.com/fabiovincenzi/fairhour/pull/222) [`6b116e7`](https://github.com/fabiovincenzi/fairhour/commit/6b116e7b5107b631ca9357bac7cf18904b64f543) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add a Spanish (`es`) translation of the web app and include it in the language switcher.

- [#242](https://github.com/fabiovincenzi/fairhour/pull/242) [`b378e3d`](https://github.com/fabiovincenzi/fairhour/commit/b378e3d6c0d8bd748005da6e58de56a40757fe79) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the running timer to the app shell: start and stop optimistically with a description, keep the elapsed time in the page title across reloads, sync tabs through BroadcastChannel, and refresh across devices on focus and polling. Conflicts are resolved by the API's single-running-timer rule.

- [#189](https://github.com/fabiovincenzi/fairhour/pull/189) [`34fd2a8`](https://github.com/fabiovincenzi/fairhour/commit/34fd2a8fc255f3b3007ffe5c0eb7d3f7838bd7ee) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Wire the typed tRPC client into the web app: the `/api/trpc` route handler with the request
  context, React Query providers, a server caller for React Server Components, localized error
  toasts mapped from tRPC error codes, and a `/health` page that calls the `health` procedure from
  both a server and a client component.

### Patch Changes

- Updated dependencies [[`9409b6a`](https://github.com/fabiovincenzi/fairhour/commit/9409b6a414410469ea49742c323d54a929343628), [`50af0e4`](https://github.com/fabiovincenzi/fairhour/commit/50af0e43f1cea05677e23a4f290fb272783744b4), [`ff25818`](https://github.com/fabiovincenzi/fairhour/commit/ff25818411729eed3020ada40ccd46bc5da3e4bf), [`7c79d72`](https://github.com/fabiovincenzi/fairhour/commit/7c79d72b24f81b08d3f485141eae5ccc44f6d2f2), [`b618d93`](https://github.com/fabiovincenzi/fairhour/commit/b618d9330e063dac99bc49c894a0fb44d08c1f70), [`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1), [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28), [`c181d98`](https://github.com/fabiovincenzi/fairhour/commit/c181d9846612bae4164d6a99fbff072ce70fd1e3), [`3f8e6a4`](https://github.com/fabiovincenzi/fairhour/commit/3f8e6a4cc67a7ab924fadadab455607b480b5f2a), [`2eec625`](https://github.com/fabiovincenzi/fairhour/commit/2eec625aad21acd11ed3c82a21495697ce33148c), [`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`0ed5509`](https://github.com/fabiovincenzi/fairhour/commit/0ed55094f37ba82a8a9a18acfa4e0ef91df1f763), [`b3776ed`](https://github.com/fabiovincenzi/fairhour/commit/b3776ed95927dec27fc0bf0a153d5e30db7c96f8), [`ea066da`](https://github.com/fabiovincenzi/fairhour/commit/ea066da87d37a4a0a6151c9e1ddca83a724619fb), [`6a038f3`](https://github.com/fabiovincenzi/fairhour/commit/6a038f3a919752ea81f7efd2919c66b50b9a9c11), [`151df97`](https://github.com/fabiovincenzi/fairhour/commit/151df97da4228b6f01f7f16435b56dbc54c12605), [`d5ae891`](https://github.com/fabiovincenzi/fairhour/commit/d5ae89152ad1ef3cfbecea506a619b6d7538024f), [`e1b1133`](https://github.com/fabiovincenzi/fairhour/commit/e1b11336c83dd6ed6ac522ef87c0fa09bba42aaf), [`616cbf7`](https://github.com/fabiovincenzi/fairhour/commit/616cbf7d72249648ecb0b3e3d5c32309595098a2), [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be), [`f5a26f3`](https://github.com/fabiovincenzi/fairhour/commit/f5a26f3338ee528ecc49c9cb409e6cb09af9b1d5), [`4116cbe`](https://github.com/fabiovincenzi/fairhour/commit/4116cbeff892b80ce45da51802c3b56ce069a3c0), [`87b0a3f`](https://github.com/fabiovincenzi/fairhour/commit/87b0a3f6724cf8bad13de24c9e777f3f35b18845), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae), [`8e6e3b8`](https://github.com/fabiovincenzi/fairhour/commit/8e6e3b81a3358bbd1e41fd7ed56146e54289e219), [`b3ea6b9`](https://github.com/fabiovincenzi/fairhour/commit/b3ea6b92a6c5624b185cc35429aa5fd3e5ea5034), [`345b337`](https://github.com/fabiovincenzi/fairhour/commit/345b337701a519c2d120d9b346c65a16d0e99e65), [`09f8a7f`](https://github.com/fabiovincenzi/fairhour/commit/09f8a7fcad38fa40f919ef66b9cc160d349427ff), [`7541040`](https://github.com/fabiovincenzi/fairhour/commit/754104007d4c4549f514d761ae08aae0dbcda4d4), [`1acbaf8`](https://github.com/fabiovincenzi/fairhour/commit/1acbaf86555cbc57163d266f1ecfe1c8f98c59b5)]:
  - @fairhour/api@0.1.0
  - @fairhour/db@0.1.0
  - @fairhour/core@0.2.0
  - @fairhour/tax-pack-it@0.2.0
  - @fairhour/pdf@0.1.0
  - @fairhour/tax-core@0.2.0
  - @fairhour/ui@0.1.0
