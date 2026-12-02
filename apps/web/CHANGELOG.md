# @fairhour/web

## 0.1.0

### Minor Changes

- [#192](https://github.com/fabiovincenzi/fairhour/pull/192) [`1e1ee2f`](https://github.com/fabiovincenzi/fairhour/commit/1e1ee2f3d5c0a1b757dcbb977c0c12a379bf71b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the "Source code" link required by AGPL-3.0 section 13: a footer link and about dialog that
  default to the upstream repository at the running version and can be overridden with
  `SOURCE_CODE_URL`.

- [#177](https://github.com/fabiovincenzi/fairhour/pull/177) [`c65936d`](https://github.com/fabiovincenzi/fairhour/commit/c65936d47675565785727cda309af50cd237fa0f) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add `@fairhour/web`, the Next.js app shell: a sidebar on desktop and a bottom bar on mobile, the
  light/dark/system theme, next-intl with English and Italian messages, remembered locale and time
  zone preferences, locale-aware number and date formatting, an installable PWA manifest with icons,
  an offline fallback page, and Playwright smoke tests with axe on desktop and mobile.

- [#190](https://github.com/fabiovincenzi/fairhour/pull/190) [`ec42292`](https://github.com/fabiovincenzi/fairhour/commit/ec422928161f89f67a3a60a26260af3378b2aa22) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add strict security headers: a nonce-based Content Security Policy with `frame-ancestors 'none'`, HSTS, `X-Frame-Options`, a referrer policy, a permissions policy and the related hardening headers on every response.

- [#189](https://github.com/fabiovincenzi/fairhour/pull/189) [`34fd2a8`](https://github.com/fabiovincenzi/fairhour/commit/34fd2a8fc255f3b3007ffe5c0eb7d3f7838bd7ee) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Wire the typed tRPC client into the web app: the `/api/trpc` route handler with the request
  context, React Query providers, a server caller for React Server Components, localized error
  toasts mapped from tRPC error codes, and a `/health` page that calls the `health` procedure from
  both a server and a client component.

### Patch Changes

- Updated dependencies [[`b618d93`](https://github.com/fabiovincenzi/fairhour/commit/b618d9330e063dac99bc49c894a0fb44d08c1f70), [`3f8e6a4`](https://github.com/fabiovincenzi/fairhour/commit/3f8e6a4cc67a7ab924fadadab455607b480b5f2a), [`2eec625`](https://github.com/fabiovincenzi/fairhour/commit/2eec625aad21acd11ed3c82a21495697ce33148c), [`b3776ed`](https://github.com/fabiovincenzi/fairhour/commit/b3776ed95927dec27fc0bf0a153d5e30db7c96f8), [`ea066da`](https://github.com/fabiovincenzi/fairhour/commit/ea066da87d37a4a0a6151c9e1ddca83a724619fb), [`151df97`](https://github.com/fabiovincenzi/fairhour/commit/151df97da4228b6f01f7f16435b56dbc54c12605), [`7541040`](https://github.com/fabiovincenzi/fairhour/commit/754104007d4c4549f514d761ae08aae0dbcda4d4)]:
  - @fairhour/api@0.1.0
  - @fairhour/db@0.1.0
  - @fairhour/ui@0.1.0
