# @fairhour/web

## 0.1.0

### Minor Changes

- [#226](https://github.com/fabiovincenzi/fairhour/pull/226) [`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add outgoing webhooks: workspace managers can register HTTPS endpoints for time-entry and invoice events, receive a one-time HMAC signing secret and inspect the delivery log. Deliveries carry a timestamped signature with replay protection, retry with exponential backoff, and refuse private network targets. The delivery secret is encrypted at rest.

- [#225](https://github.com/fabiovincenzi/fairhour/pull/225) [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add personal access tokens: users create scoped tokens (read, write) with an optional expiry, see the secret once, and revoke them later. Only a SHA-256 hash and a display prefix are stored, authentication records the last-used time, and tokens stay personal to their creator and workspace. The API-token settings page lists and manages the tokens.

- [#212](https://github.com/fabiovincenzi/fairhour/pull/212) [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add passkeys (WebAuthn) through Better Auth's passkey plugin: users can register, list and remove passkeys in account settings and sign in without email on supported browsers. The database gains a `passkeys` table with its migration.

- [#192](https://github.com/fabiovincenzi/fairhour/pull/192) [`1e1ee2f`](https://github.com/fabiovincenzi/fairhour/commit/1e1ee2f3d5c0a1b757dcbb977c0c12a379bf71b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the "Source code" link required by AGPL-3.0 section 13: a footer link and about dialog that
  default to the upstream repository at the running version and can be overridden with
  `SOURCE_CODE_URL`.

- [#177](https://github.com/fabiovincenzi/fairhour/pull/177) [`c65936d`](https://github.com/fabiovincenzi/fairhour/commit/c65936d47675565785727cda309af50cd237fa0f) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add `@fairhour/web`, the Next.js app shell: a sidebar on desktop and a bottom bar on mobile, the
  light/dark/system theme, next-intl with English and Italian messages, remembered locale and time
  zone preferences, locale-aware number and date formatting, an installable PWA manifest with icons,
  an offline fallback page, and Playwright smoke tests with axe on desktop and mobile.

- [#221](https://github.com/fabiovincenzi/fairhour/pull/221) [`a44d075`](https://github.com/fabiovincenzi/fairhour/commit/a44d075c0870781140c3813ba95977ab0fc55382) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add a French (`fr`) translation of the web app and register it in the language switcher, following French typography with non-breaking spaces before `:` `?` `!`.

- [#190](https://github.com/fabiovincenzi/fairhour/pull/190) [`ec42292`](https://github.com/fabiovincenzi/fairhour/commit/ec422928161f89f67a3a60a26260af3378b2aa22) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add strict security headers: a nonce-based Content Security Policy with `frame-ancestors 'none'`, HSTS, `X-Frame-Options`, a referrer policy, a permissions policy and the related hardening headers on every response.

- [#222](https://github.com/fabiovincenzi/fairhour/pull/222) [`6b116e7`](https://github.com/fabiovincenzi/fairhour/commit/6b116e7b5107b631ca9357bac7cf18904b64f543) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add a Spanish (`es`) translation of the web app and include it in the language switcher.

- [#189](https://github.com/fabiovincenzi/fairhour/pull/189) [`34fd2a8`](https://github.com/fabiovincenzi/fairhour/commit/34fd2a8fc255f3b3007ffe5c0eb7d3f7838bd7ee) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Wire the typed tRPC client into the web app: the `/api/trpc` route handler with the request
  context, React Query providers, a server caller for React Server Components, localized error
  toasts mapped from tRPC error codes, and a `/health` page that calls the `health` procedure from
  both a server and a client component.

### Patch Changes

- Updated dependencies [[`9409b6a`](https://github.com/fabiovincenzi/fairhour/commit/9409b6a414410469ea49742c323d54a929343628), [`ff25818`](https://github.com/fabiovincenzi/fairhour/commit/ff25818411729eed3020ada40ccd46bc5da3e4bf), [`7c79d72`](https://github.com/fabiovincenzi/fairhour/commit/7c79d72b24f81b08d3f485141eae5ccc44f6d2f2), [`b618d93`](https://github.com/fabiovincenzi/fairhour/commit/b618d9330e063dac99bc49c894a0fb44d08c1f70), [`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1), [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28), [`c181d98`](https://github.com/fabiovincenzi/fairhour/commit/c181d9846612bae4164d6a99fbff072ce70fd1e3), [`3f8e6a4`](https://github.com/fabiovincenzi/fairhour/commit/3f8e6a4cc67a7ab924fadadab455607b480b5f2a), [`2eec625`](https://github.com/fabiovincenzi/fairhour/commit/2eec625aad21acd11ed3c82a21495697ce33148c), [`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`b3776ed`](https://github.com/fabiovincenzi/fairhour/commit/b3776ed95927dec27fc0bf0a153d5e30db7c96f8), [`ea066da`](https://github.com/fabiovincenzi/fairhour/commit/ea066da87d37a4a0a6151c9e1ddca83a724619fb), [`151df97`](https://github.com/fabiovincenzi/fairhour/commit/151df97da4228b6f01f7f16435b56dbc54c12605), [`d5ae891`](https://github.com/fabiovincenzi/fairhour/commit/d5ae89152ad1ef3cfbecea506a619b6d7538024f), [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae), [`09f8a7f`](https://github.com/fabiovincenzi/fairhour/commit/09f8a7fcad38fa40f919ef66b9cc160d349427ff), [`7541040`](https://github.com/fabiovincenzi/fairhour/commit/754104007d4c4549f514d761ae08aae0dbcda4d4)]:
  - @fairhour/api@0.1.0
  - @fairhour/db@0.1.0
  - @fairhour/core@0.2.0
  - @fairhour/ui@0.1.0
