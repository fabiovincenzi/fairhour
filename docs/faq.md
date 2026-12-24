# Frequently asked questions

Short answers to the questions people ask most about Fairhour. If yours is not here, ask in
[GitHub Discussions](https://github.com/fabiovincenzi/fairhour/discussions) or open an issue.

## Is Fairhour free?

Yes. Fairhour is open source: the apps are AGPL-3.0, the tax engine and the money library are MIT,
and the documentation is CC BY 4.0. There is no license fee to run your own instance and no paid
plan today. The [license summary](/fairhour/license/) explains what each license allows.

## Can I self-host Fairhour?

Yes, self-hosting is a design goal, not an afterthought. A production instance is **one container
plus PostgreSQL 16**, with no dependency on a hosting vendor and no data leaving your server unless
you configure error reporting or tracing. The production image, compose file and complete
[self-hosting guide](/fairhour/self-hosting/) are available today, and the environment variable
reference is generated from the repository's `.env.example`.

## Is Fairhour tax advice?

No. Fairhour computes figures from the rules a country pack documents and shows the legal source
of each step, but the result is **informational**: it is not tax, legal or accounting advice.
Always verify an invoice with your accountant before you issue it. Every tax pack says so, and the
[Italy tax pack](/fairhour/tax-packs/it/) documents exactly which sources it follows and which
points are still open.

## Does Fairhour support my country?

Italy is the reference country, with both the _regime forfettario_ and the _regime ordinario_. A
generic pack covers a configurable VAT or sales tax (or no tax at all) for other countries. Every
other country needs its own pack, written and reviewed by the community.

## How do I add my country?

Open a [tax pack request](https://github.com/fabiovincenzi/fairhour/issues/new?template=tax_pack_request.yml)
so the scope can be agreed on, then follow [Adding a tax pack for your
country](/fairhour/contributing/tax-packs/). You do not need to be both an accountant and a
developer: a pair, one who knows the rules and one who knows the toolchain, works well. The
[generic tax pack](/fairhour/tax-packs/generic/) shows the smallest pack; the template package is
the starting point for a new one.

## What can I use today?

Everything described in the [user guide](/fairhour/guides/time-tracking/): the web app with
clients, projects, tasks, the timer, manual entries, quick add, the week calendar, rates, budgets,
invoice computation with an explanation trace, FatturaPA XML export, reports with PDF and CSV
exports and signed read-only share links, sign-in with magic links, OAuth and passkeys,
workspaces and roles, audit logging, data export and account deletion, the desktop companion, the
public REST API with personal access tokens and webhooks, and self-hosting with Docker Compose.
The [introduction](/fairhour/getting-started/introduction/#roadmap) has the full roadmap.

## Which languages are available?

The web app ships with English, Italian, Spanish, French, German, Dutch and Brazilian Portuguese.
The documentation is available in English and Italian, with other pages falling back to English;
more translations are welcome. The [translation guide](/fairhour/contributing/translations/) explains
how to add one.

## Can I use the tax engine in my own application?

Yes. `@fairhour/money`, `@fairhour/tax-core` and the `@fairhour/tax-pack-*` packages are MIT, so
you can embed them in proprietary software as long as you keep the MIT notice. The apps
themselves are AGPL-3.0: if you run a modified version as a service for other people, they must be
able to get its source. See the [license summary](/fairhour/license/).

## How can I contribute?

Every kind of contribution counts: code, tax packs, translations, documentation, design, bug
reports and reviews. Start with [CONTRIBUTING.md](/fairhour/contributing/guide/) for the
development setup, the workflow and the sign-off, then pick a
[contributing guide](/fairhour/contributing/).
