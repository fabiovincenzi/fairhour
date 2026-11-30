# Frequently asked questions

Short answers to the questions people ask most about Fairhour. If yours is not here, ask in
[GitHub Discussions](https://github.com/fabiovincenzi/fairhour/discussions) or open an issue.

## Is Fairhour free?

Yes. Fairhour is open source: the apps are AGPL-3.0, the tax engine and the money library are MIT,
and the documentation is CC BY 4.0. There is no license fee to run your own instance and no paid
plan today. The [license summary](/fairhour/license/) explains what each license allows.

## Can I self-host Fairhour?

Yes, self-hosting is a design goal, not an afterthought. A production instance will be **one
container plus PostgreSQL 16**, with no dependency on a hosting vendor and no data leaving your
server unless you configure error reporting or tracing. The production image and the complete
[self-hosting guide](/fairhour/self-hosting/) arrive in v0.8; the environment variable reference
is already generated from the repository's `.env.example`.

## Is Fairhour tax advice?

No. Fairhour computes figures from the rules a country pack documents and shows the legal source
of each step, but the result is **informational**: it is not tax, legal or accounting advice.
Always verify an invoice with your accountant before you issue it. Every tax pack says so, and the
[Italy tax pack](tax-packs/it.md) documents exactly which sources it follows and which points are
still open.

## Does Fairhour support my country?

Italy is the reference country, with both the _regime forfettario_ and the _regime ordinario_. A
generic pack covers a configurable VAT or sales tax (or no tax at all) for other countries. Every
other country needs its own pack, written and reviewed by the community.

## How do I add my country?

Open a [tax pack request](https://github.com/fabiovincenzi/fairhour/issues/new?template=tax_pack_request.yml)
so the scope can be agreed on, then follow [Adding a tax pack for your
country](contributing/tax-packs.md). You do not need to be both an accountant and a developer: a
pair, one who knows the rules and one who knows the toolchain, works well. The [generic tax
pack](tax-packs/generic.md) shows the smallest pack; the template package is the starting point
for a new one.

## What can I use today?

The project is in early development. The exact money library, the time math, the tax engine and
the Italy and generic packs exist as libraries (v0.2). The web app, database and sign-in are
planned for v0.3 and v0.4, self-hosting for v0.8 and the desktop companion for v0.9. The
[introduction](getting-started/introduction.md) has the full roadmap.

## Which languages are available?

The interface and the documentation ship in English and Italian; more translations are welcome.
The [translation guide](contributing/translations.md) explains how to add one.

## Can I use the tax engine in my own application?

Yes. `@fairhour/money`, `@fairhour/tax-core` and the `@fairhour/tax-pack-*` packages are MIT, so
you can embed them in proprietary software as long as you keep the MIT notice. The apps
themselves are AGPL-3.0: if you run a modified version as a service for other people, they must be
able to get its source. See the [license summary](/fairhour/license/).

## How can I contribute?

Every kind of contribution counts: code, tax packs, translations, documentation, design, bug
reports and reviews. Start with [CONTRIBUTING.md](../CONTRIBUTING.md) for the development setup,
the workflow and the sign-off, then pick a [contributing guide](contributing/README.md).
