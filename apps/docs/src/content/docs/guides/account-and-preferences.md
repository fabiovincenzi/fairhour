---
title: Account, sign-in and preferences
description: Sign in with a magic link, Google, GitHub or a passkey, and manage your profile, language, time zone, theme and notifications.
sidebar:
  order: 7
---

## Signing in

Fairhour has no passwords. The **Sign in** page offers:

- **Email magic link.** Enter your email address and follow the link that arrives; it expires after
  a few minutes. **Create an account** asks for your name too. Your first sign-in creates a
  personal workspace where you are the owner.
- **Google or GitHub**, when the operator of your instance has configured them. The buttons appear
  only for configured providers.
- **A passkey**, once you have added one to your account: sign in with your fingerprint, face or
  device PIN.

If an email does not arrive, check the spam folder and the operator's SMTP settings
([self-hosting email](/fairhour/self-hosting/email/)).

## Your account

Open **Account** from the menu with your name. There you can change:

- your **name** (the email address you sign in with is fixed);
- your **language**, one of the shipped locales;
- your **time zone**, used for dates, weeks and reports.

**Passkeys** are listed below the profile form. Add one with a label such as "Work laptop", or
remove one you no longer use. Passkey support depends on the browser and device; in demo mode the
passkey section is hidden.

## Preferences

The **Preferences** panel in the sidebar (or the top bar on a phone) changes, on this device:

- **Language**, saved in a cookie and applied immediately;
- **Time zone** for dates and reports;
- **Theme**: system, light or dark.

The language and time zone you pick on the account page are stored in your profile, so they follow
you to another browser; the preferences panel is a quick local override.

## Workspace and integrations

Workspace tax profiles, API tokens and webhooks are in [workspace settings](/fairhour/guides/workspace-settings/).
Members, roles and invitations are described in
[workspaces and roles](/fairhour/guides/workspaces-and-roles/).

## About and source code

The footer has a **Source code** link and an **About** dialog with the running version and the
license notice. On a modified self-hosted instance the operator points `SOURCE_CODE_URL` at their
source to satisfy AGPL-3.0 section 13
([self-hosting](/fairhour/self-hosting/#running-a-modified-version)).

## Signing out, export and deletion

Use **Sign out** in the menu with your name. Data export, account deletion and retention are
described in [data export, deletion and retention](/fairhour/guides/data-retention/).
