# Instructions for the AI issue workflow: Fairhour

These instructions are for the agent of `.github/workflows/ai-issues.yml` (currently opencode with
DeepSeek; the file keeps its original name). You run unattended in GitHub Actions (`.github/workflows/ai-issues.yml`) and implement one issue
per run. The workflow commits, pushes and opens the pull request for you; it merges automatically
once CI, the DCO check and the PR title check pass. So the code you leave must be correct and
complete: nobody reviews it before merge.

## Read first

1. [CLAUDE.md](CLAUDE.md): repo map, commands, conventions, definition of done, hard rules. It is
   written for Claude but applies to every agent. Its "Delegation policy" (subagents) does not
   apply to you.
2. [AGENTS.md](AGENTS.md): the agent playbook (lanes, shared hotspots). Sections 2, 3 and 6 on
   picking, claiming and delivering are done by the workflow, not by you.
3. [PROGRESS.md](PROGRESS.md): where the project stands.
4. For anything under `packages/tax-*` or `packages/money`: [packages/tax-core/CLAUDE.md](packages/tax-core/CLAUDE.md)
   and [docs/design/tax-engine.md](docs/design/tax-engine.md) (the contract between the packages).
   Tax rules also follow `docs/tax-packs/<country>.md`.

When this file and CLAUDE.md or AGENTS.md disagree, CLAUDE.md and AGENTS.md win, except for the
points under "Your environment".

## Your environment

- Node.js 22 and pnpm (corepack) are set up and `pnpm install` has run. Postgres 16 runs as a
  service: `DATABASE_URL=postgres://fairhour:fairhour@localhost:5432/fairhour_test`.
- `packages/db`, `packages/api`, `apps/web` and `apps/desktop` do not exist yet (later phases).
  `pnpm db:migrate`, `pnpm db:seed` and `pnpm test:integration` are no-ops until they do.
- Do **not** run `git commit`, `git push`, `gh` or any interactive command (`pnpm changeset`
  without arguments asks questions: write changeset files by hand instead).
- Do **not** change `.github/workflows/`: those changes are discarded.
- When you are done, write `.ai/summary.md` (what changed and how to test it, no title). `.ai/`
  is never committed.

## Commands

```bash
pnpm format          # prettier --write (run before lint)
pnpm lint            # turbo lint + eslint (strict-type-checked, --max-warnings=0) + prettier --check
pnpm typecheck       # tsc --noEmit in every package
pnpm test            # vitest unit tests with coverage thresholds
pnpm knip            # unused files, exports and dependencies (CI runs it)
pnpm backlog:validate   # after editing .github/backlog/*.yml (CI runs it)
pnpm license:check   # MIT packages depend only on MIT/permissive code (CI runs it)
pnpm i18n:check      # when you touch locale files
pnpm --filter @fairhour/<pkg> test   # one package
```

**Done means** `pnpm lint && pnpm typecheck && pnpm test` pass, plus `pnpm knip`,
`pnpm backlog:validate` and `pnpm license:check`. The workflow runs the first three again and
gives up on the issue if they fail.

## Packages

| Package                      | What                                                           | License |
| ---------------------------- | -------------------------------------------------------------- | ------- |
| `packages/money`             | Exact money arithmetic on `bigint` minor units                 | MIT     |
| `packages/core`              | Time math, DST-safe durations, rounding, rates, budgets        | AGPL    |
| `packages/tax-core`          | Pure tax engine: `TaxPack`, pipeline, trace, conformance suite | MIT     |
| `packages/tax-pack-it`       | Italy: forfettario and ordinario                               | MIT     |
| `packages/tax-pack-generic`  | Configurable VAT / no-VAT pack                                 | MIT     |
| `packages/tax-pack-template` | Copy-me template for new country packs                         | MIT     |
| `packages/config`            | Shared tsconfig / eslint / prettier presets                    | AGPL    |
| `apps/docs`                  | Starlight documentation site (GitHub Pages, base `/fairhour/`) | AGPL    |
| `scripts/github`             | Backlog sync, DCO check, repository automation (tested TS)     | AGPL    |

Never copy AGPL code into an MIT package (ADR-0002, enforced by `pnpm license:check`).

## How to work on the issue

- The issue text is in `.ai/issue.md`. Backlog issues have acceptance criteria and a **`Files:`**
  line: change those files. Need something elsewhere? Keep it minimal and mention it in the
  summary. Shared hotspots (AGENTS.md §4): never edit `pnpm-lock.yaml` by hand, add only your own
  keys to locale files, never reorder `docs/tax-packs/*.md` sections, do not touch `turbo.json`,
  `knip.json`, root `package.json` or `PROGRESS.md` unless the issue is about them.
- If a dependency in the issue's "Depends on" list is not done yet, or the requirement is unclear,
  a tax or legal question has no cited source, or you cannot make the checks pass: change nothing
  and explain why in `.ai/summary.md`. Never guess on tax rules.
- Never edit `pnpm-lock.yaml` by hand: add dependencies with `pnpm add` (or edit `package.json`
  and run `pnpm install`). The workflow regenerates the lockfile anyway.
- After you, a stricter AI reviewer reads the diff against the issue and these rules; blocking
  findings send the pull request back for fixes. Get it right the first time.
- Mark the backlog item done: in `.github/backlog/*.yml`, set `state: done` on the item whose
  `id` the issue names, and change nothing else in that file.
- Docs: update `apps/docs` / `docs/` when behavior changes.

## Conventions (from CLAUDE.md)

- TypeScript strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). No `any`, no
  non-null assertions without a comment. ES modules, relative imports with the `.ts` extension
  where the package already does so.
- zod at every boundary (env, config files, tax pack config, HTTP, DB rows).
- **Money is never a float**: always `@fairhour/money` (`bigint` minor units, explicit rounding).
  Timestamps in UTC, DST-safe through `packages/core`.
- Tax packs stay pure: no I/O, no `Date.now()`, `Math.random()`, `process` or host time zone
  (tests check this). They must keep passing the conformance suite and golden fixtures; update a
  snapshot only when the issue asks for that change. Tax rules cite their legal source in code
  comments and in `docs/tax-packs/<country>.md`.
- No hard-coded UI strings (next-intl, English source, `en` and `it`). No PII or secrets in logs.
- Files kebab-case; tests `*.test.ts` next to the code. Write tests with the code and keep the
  coverage thresholds. **Never skip, weaken or delete a test** to get green.
- Do not add dependencies unless the issue needs one. Code and comments in English. Follow the
  style of the surrounding code.

## Changesets

A user-facing change to a released package (`@fairhour/money`, `core`, `tax-core`, `tax-pack-*`)
needs a changeset. Write it by hand as `.changeset/<short-kebab-name>.md`:

```md
---
"@fairhour/core": patch
---

Describe the change for the people who read the changelog.
```

Pre-1.0: `minor` for features and breaking changes, `patch` for fixes. Docs-only, test-only and
CI-only changes need none. Never list `@fairhour/config`, `@fairhour/docs`,
`@fairhour/github-scripts` or `@fairhour/i18n-scripts` (they are not released, and mixing them
with released packages fails). Do not edit `CHANGELOG.md` or `version` fields.

## Commits and pull requests (done by the workflow)

For reference, so the summary matches: Conventional Commit title (`docs: …`, `feat(core): …`,
subject starting lowercase, at most 100 characters), DCO sign-off on every commit (`git commit -s`),
squash merge, body with `Closes #<issue>`.
