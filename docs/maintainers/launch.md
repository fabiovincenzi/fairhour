# Launch checklist

Fairhour reaches v1.0 when the product is usable, documented and safe to self-host, and when we
can tell people about it without overselling it. This page is the maintainers' checklist for that
launch. The work items are in [`.github/backlog/11-launch.yml`](../../.github/backlog/11-launch.yml)
and the [v1.0 Launch milestone](https://github.com/fabiovincenzi/fairhour/milestones).

A good launch is repeatable: a solid release first, then one channel at a time, with someone
available to answer questions and fix problems while people are looking.

## Before launch

- [ ] The v1.0 milestone has no open `P0` or `P1` issues; everything else is scheduled or
      explicitly accepted.
- [ ] `main` is green: CI, DCO, PR title, CodeQL, dependency review, license check, i18n check,
      docs link checker and `pnpm knip`.
- [ ] A release candidate is tagged and the multi-arch image is on GHCR; the
      [release process](release-process.md) was followed and the changelog is readable.
- [ ] A clean machine can self-host from the published compose file and `.env.example`: the
      [self-hosting guide](https://fabiovincenzi.github.io/fairhour/self-hosting/) is current,
      migrations run, backups and upgrades are documented, `MIGRATE_ON_BOOT` behaves as described.
- [ ] The documentation pass is done: getting started, every feature guide, self-hosting, API and
      tax packs are reachable from the docs site, and the link checker is green.
- [ ] The README has current light and dark screenshots, a short timer-to-invoice GIF, working
      badges and links to the demo and docs.
- [ ] The public demo runs on its own host with seeded data, resets nightly, has no email or
      destructive settings and is clearly labelled as a demo. Point to it from the README and the
      docs.
- [ ] The Italian tax figures and their legal sources have been reviewed against the cited
      statutes. The "informational, verify with your accountant" warning is visible in the app,
      the README and the docs.
- [ ] Security is ready: private vulnerability reporting is on, no secrets are in the repository,
      dependencies are current, and the production image runs as a non-root user.
- [ ] A rollback plan exists: the previous image tag, a database backup, and who can deploy it.
- [ ] Someone is on support duty for launch day (GitHub issues and Discussions, email, the demo)
      and a second maintainer can cover another time zone if possible.
- [ ] Launch assets are ready: logo, screenshots, GIF, a short video or script, social preview
      image, and the text of the release post.
- [ ] The date is agreed and does not collide with a major holiday or a big industry event. A
      weekday in the first half of the week is easier to support.

## Launch day

- [ ] Publish the GitHub Release, the changelog entry and the docs, then deploy the demo.
- [ ] Post to the chosen channels in this order: the project blog or release notes, then one
      community channel, then Show HN, then Product Hunt when scheduled. Do not flood every
      channel at the same minute.
- [ ] Pin a short "Welcome, we are here" discussion so new visitors can ask questions in one
      place.
- [ ] Watch the error rate, the demo and the issue tracker. Acknowledge every report, label
      bugs, and do not argue in public.
- [ ] Keep the rollback ready and use it if the demo or the release is broken.
- [ ] At the end of the day, write down what happened: traffic, sign-ups or demo use, the best
      questions, the bugs found and the channels worth repeating.

## Show HN

Hacker News rewards a working thing and an honest story, not a sales page.

- **When**: a weekday morning in the US (around 07:00–10:00 Eastern / 04:00–07:00 Pacific).
  Avoid weekends and days with a major tech announcement.
- **Title**: start with `Show HN:` and describe the product in plain words, for example
  `Show HN: Fairhour – self-hosted time tracking that computes your invoice`. Keep it under 80
  characters, avoid hype and do not add emojis or a call to action.
- **URL**: the demo or the GitHub repository, so people can try or read the code immediately.
  A landing page with no product behind it is usually flagged.
- **First comment**: write it yourself, right after submitting. Say what Fairhour is, who it is
  for, why you built it, what makes the tax engine different, the stack (Next.js, tRPC, Drizzle,
  PostgreSQL, a pure TypeScript tax engine), and what is still missing. End with a specific
  question: which country's tax pack should come next, or which part of the flow is confusing.
- **Be honest** about the early state and the tax disclaimer. Mention that it is self-hostable
  and open source, and that Italy is the reference pack.
- **Never** ask for upvotes, use a voting ring or ask colleagues to post supportive comments.
  Answer questions in the thread for the first few hours; short, technical answers work best.
- **Prepare answers** to the obvious questions: why not Toggl or Harvest, how the tax rules are
  sourced, whether it is free, what self-hosting requires, how data and backups are handled, and
  when other countries arrive.
- **If it does not take off**, that is normal. The thread stays useful for search; learn from it
  and try a later update with a concrete new feature.

## Product Hunt

Product Hunt is a directory launch, so the gallery and the first comment matter as much as the
link.

- **When**: schedule the launch for 12:01 AM Pacific on a weekday. Prepare the page a few days in
  advance so nothing has to be uploaded on the day.
- **Page**: complete the maker profile, add a clear tagline, a short description and a link to
  the demo. Use the current Product Hunt image sizes and video limits from its help centre.
- **Gallery**: three to five screenshots that tell the story (timer, entry list, invoice
  computation with the tax trace, reports) plus one short GIF. The first image should show the
  product, not only a logo.
- **First comment**: introduce yourself, explain the problem (freelancers need the invoice
  amount, not only the hours), show the tax trace and the country packs, and link the repository
  and docs. State clearly that it is free, open source and self-hostable. Invite honest feedback
  and say which countries are next.
- **Supporters**: ask people to try it and leave honest feedback, never to upvote. Incentives,
  vote exchanges and automated voting violate the platform rules and can remove the launch.
- **Reply** to every comment during the day, including criticism. Thank people for feature ideas
  and point them to the issue tracker.
- **Follow up** after the launch: write down which questions came up, turn repeated requests
  into issues and add them to the roadmap if they fit.

## awesome-selfhosted

[awesome-selfhosted](https://github.com/awesome-selfhosted/awesome-selfhosted) is a curated list
of free software you can host yourself. Submit Fairhour only after a stable v1.0 release exists;
the list does not accept alpha or beta software.

1. Read the repository's `CONTRIBUTING.md` and the current rules for the _Time Tracking_
   section. Requirements generally include a free and open-source license, a public source
   repository, self-hostability without a proprietary service, and a working website or demo.
2. Add one entry in the _Time Tracking_ section, in alphabetical order, following the existing
   format. A draft to adapt:

   ```markdown
   - [Fairhour](https://github.com/fabiovincenzi/fairhour) - Self-hosted time tracking that turns tracked time into invoice amounts through country-specific tax packs. ([Source Code](https://github.com/fabiovincenzi/fairhour)) `AGPL-3.0` `TypeScript`
   ```

   Use the language tag that the list currently uses for Node.js or TypeScript, and keep the
   description factual and short. The demo is not the product: link the repository, not a
   marketing page.

3. Open a pull request that changes only that entry, with a title such as
   `Add Fairhour to Time Tracking`. In the description, say what it is, that it is AGPL-3.0,
   that it is self-hostable with Docker Compose, and link the docs and the release.
4. If a maintainer asks for changes, answer quickly and keep the pull request to one entry. Do
   not submit the same project under several categories.
5. After it is merged, add the badge or link to the README only if the list's rules allow it.

Other directories (self-hosted app lists, privacy guides, AlternativeTo) can follow later, one
at a time and with the same rules: a stable release, an honest description and no paid
placement.

## After launch

- [ ] Triage every new issue and discussion, label it, and reply within a few days.
- [ ] Turn repeated feedback into backlog items and update the [roadmap](../../ROADMAP.md).
- [ ] Credit new contributors with all-contributors and thank the people who reported bugs.
- [ ] Run a short retrospective: what worked, what broke, which channel was worth it, and what
      the next milestone needs.
- [ ] Keep the demo and the docs in step with the release. A stale demo is worse than no demo.
