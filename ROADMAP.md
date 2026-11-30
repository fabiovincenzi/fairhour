# Roadmap

Fairhour is built in the open. This page is the public view of where the project is and where
it is going; the live, item-by-item view is on GitHub in the
[milestones](https://github.com/fabiovincenzi/fairhour/milestones) and
[issues](https://github.com/fabiovincenzi/fairhour/issues).

The roadmap is planned as code: every item lives in
[`.github/backlog`](.github/backlog), with acceptance criteria, dependencies and the files it
owns. Merging a change to `main` syncs that YAML to GitHub, so the issues, labels and milestones
are always the source of truth.

## Guiding principles

- **Self-hosting first.** Your data stays on your server, with a documented `docker compose up`
  and no mandatory cloud service.
- **The invoice is the goal.** Tracking time is only useful if the numbers you send a client are
  right: taxable base, contributions, VAT, withholding, totals and net payable.
- **Explainable tax rules.** Every pack cites its legal source and shows the computation step by
  step. Tax figures remain informational until a professional verifies them.
- **Country packs are pluggable.** Italy is the reference implementation; the generic pack and
  the template make new countries possible without forking the engine.
- **Open source end to end.** The apps are AGPL-3.0, the reusable money and tax libraries are
  MIT, and the documentation is CC BY 4.0 (see [ADR-0002](docs/adr/0002-licensing.md)).

## Milestones

Each milestone is one phase. The milestone name links to the issues planned for it; the
[milestones page](https://github.com/fabiovincenzi/fairhour/milestones) shows the progress bars.

| Milestone                                                                                                                                      | Status  | What it delivers                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| [v0.1 Foundation](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.1+Foundation%22)                             | Done    | AI dev setup, governance, backlog as code, CI, monorepo tooling and the documentation site skeleton.        |
| [v0.2 Core & Tax Engine](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.2+Core+%26+Tax+Engine%22)             | Done    | Exact money arithmetic, time math, rates, the `TaxPack` engine, Italy and generic packs, conformance suite. |
| [v0.3 Data & Auth](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.3+Data+%26+Auth%22)                         | Next    | PostgreSQL schema, migrations, seed, authentication, workspaces and roles, tenant isolation.                |
| [v0.4 Web MVP](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.4+Web+MVP%22)                                   | Planned | CRUD, timer, entries list and calendar, rates, invoice computation screen, English and Italian.             |
| [v0.5 Reports](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.5+Reports%22)                                   | Planned | Dashboards, charts, PDF and CSV exports, signed and expiring share links.                                   |
| [v0.6 Hardening](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.6+Hardening%22)                               | Planned | End-to-end tests, accessibility, security headers, rate limiting and performance budgets.                   |
| [v0.7 Public API & Webhooks](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.7+Public+API+%26+Webhooks%22)     | Planned | Public REST API with OpenAPI, personal access tokens and outgoing webhooks.                                 |
| [v0.8 Self-hosting & Releases](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.8+Self-hosting+%26+Releases%22) | Planned | Production compose, GHCR images, release pipeline and the self-hosting guide.                               |
| [v0.9 Desktop Companion](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.9+Desktop+Companion%22)               | Planned | Tauri tray timer, idle detection and private, opt-in activity suggestions.                                  |
| [v0.10 FatturaPA](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v0.10+FatturaPA%22)                             | Planned | FatturaPA (FPR12) XML export validated against the official XSD.                                            |
| [v1.0 Launch](https://github.com/fabiovincenzi/fairhour/issues?q=is%3Aissue+milestone%3A%22v1.0+Launch%22)                                     | Planned | Launch polish: demo data, screenshots, a documentation pass, the launch checklist and the public roadmap.   |

Phases 0 and 1 shipped the foundation and phase 2 the money, core and tax libraries. Phase 3
(data and authentication) is the next large block. Some independent work can run in parallel
with it, such as the PDF timesheet, CSV export and the tax-engine review follow-ups; see
`pnpm backlog:status` for the current list.

The launch documentation (this roadmap and the [launch checklist](docs/maintainers/launch.md))
is prepared ahead of time. The v1.0 milestone is complete only when the earlier milestones are
done.

## How to propose an item

Anyone can propose a change. The earlier you discuss it, the easier it is to fit into a
milestone.

1. **Search first.** Look through the [issues](https://github.com/fabiovincenzi/fairhour/issues)
   and [milestones](https://github.com/fabiovincenzi/fairhour/milestones), and check the
   [backlog](.github/backlog) for something that already covers it.
2. **Start a discussion.** For a new feature, a behaviour change or anything with a design
   question, open a thread in
   [GitHub Discussions → Ideas](https://github.com/fabiovincenzi/fairhour/discussions/categories/ideas).
   Explain the problem, who it helps and what you would like to happen. A maintainer will say
   whether it fits the roadmap and which milestone it could join.
3. **Open an issue.** Use the
   [issue forms](https://github.com/fabiovincenzi/fairhour/issues/new/choose):
   - [Feature request](https://github.com/fabiovincenzi/fairhour/issues/new?template=feature_request.yml)
   - [Bug report](https://github.com/fabiovincenzi/fairhour/issues/new?template=bug_report.yml)
   - [Tax pack request](https://github.com/fabiovincenzi/fairhour/issues/new?template=tax_pack_request.yml)
   - [Translation request](https://github.com/fabiovincenzi/fairhour/issues/new?template=translation_request.yml)
   - [Documentation issue](https://github.com/fabiovincenzi/fairhour/issues/new?template=docs.yml)

   Security problems never go in a public issue: use the private reporting process in
   [SECURITY.md](SECURITY.md).

4. **Let triage happen.** A maintainer follows the [triage guide](docs/maintainers/triage.md),
   labels the issue and either schedules it in a milestone or explains why it is not planned.
   Small fixes, translations and documentation improvements can go straight to a pull request.
5. **Roadmap-sized work becomes backlog code.** If the item is accepted into a milestone, it is
   added to `.github/backlog/*.yml` (the phase files are listed in
   [`.github/backlog/README.md`](.github/backlog/README.md)). The YAML also records
   `depends_on`, so an item is `status: ready` only when everything it needs is done. For large
   items, a pull request that adds the YAML is welcome after the approach has been agreed.

Changing the body of a synced issue by hand does not change the plan: the next sync either
keeps your edit and warns, or restores the managed body. Edit the YAML instead (one item per
pull request is enough), or comment on the issue and a maintainer will do it.

## How to pick something up

- `status: ready` means the item is scoped, unblocked and free to take. Comment on the issue
  before you start so nobody duplicates the work.
- `status: blocked` means a dependency is still open; the sync flips it to `ready` when the
  dependency closes.
- [`good first issue`](https://github.com/fabiovincenzi/fairhour/labels/good%20first%20issue)
  items are small, self-contained and documented, and are a good entry point.
- [`help wanted`](https://github.com/fabiovincenzi/fairhour/labels/help%20wanted) items are
  important to maintainers but not yet taken.
- Tax packs for a new country always need someone who can read the local law. Start with
  [the tax pack guide](docs/contributing/tax-packs.md) and the
  [tax pack request](https://github.com/fabiovincenzi/fairhour/issues/new?template=tax_pack_request.yml)
  form.

The full workflow (branch naming, commits, developer certificate of origin, changesets and
review) is in [CONTRIBUTING.md](CONTRIBUTING.md). Maintainers can use the optional
[GitHub Projects board](docs/maintainers/project-board.md) for a kanban view of the same data.

## Keeping the roadmap current

`PROGRESS.md` is the hand-off between sessions; `docs/maintainers/launch.md` covers the launch
itself. When a phase closes, the milestone is marked as done, the next one becomes current, and
this page is updated in the same pull request. Deprecated or out-of-scope ideas stay visible in
the issue history rather than disappearing from the roadmap.
