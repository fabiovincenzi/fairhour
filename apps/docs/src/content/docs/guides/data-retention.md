---
title: Data export, deletion and retention
description: What Fairhour stores, how to download a copy of everything, what deleting your account removes or anonymizes, and what tax law requires it to keep.
sidebar:
  order: 10
---

Fairhour is built to keep your data portable and to delete it when you ask. This page explains
what an export contains, what account deletion does, and which records outlive the account
because tax and accounting law requires them.

## Export your data

You can download **everything Fairhour holds about you** as one JSON file. The document is
versioned so a tool can check that it understands the format before reading it:

```json
{
  "format": "fairhour.gdpr.export",
  "version": 1,
  "generatedAt": "2026-03-04T05:06:07.000Z",
  "subject": { "id": "…", "name": "…", "email": "…" },
  "workspaces": [
    {
      "workspace": { "id": "…", "name": "…", "role": "owner" },
      "records": {
        "clients": [],
        "projects": [],
        "timeEntries": [],
        "invoices": []
      }
    }
  ],
  "retention": { "invoices": "…" }
}
```

The export includes:

- your account profile (name, email, locale, time zone) and the workspaces you belong to with
  your role in each;
- the content of those workspaces: clients, projects, tasks, tags, time entries, rates, budgets,
  expenses, tax profiles, invoices and their lines and computation snapshots;
- the `retention` field, which repeats the policy below so the file is self-explanatory.

It never includes secrets or data that would let someone sign in as you: no password, provider
tokens, session tokens or invitation tokens. The file is generated for the signed-in user only;
there is no way to ask for another person's export.

## Delete your account

Deleting an account is irreversible and needs an explicit confirmation. When it completes,
Fairhour:

- removes your profile, sessions, sign-in accounts and pending invitations;
- removes or anonymizes personal data in time entries, expenses and other records you created;
- removes your memberships, so you no longer appear in any workspace;
- replaces your name and email with neutral values and a reserved, non-deliverable address, and
  clears audit actors to `null` (the history stays, without identifying you);
- **keeps every invoice** — issued, void and drafts — and the records needed to prove them, as
  described below.

If you own a workspace with other members, remove or transfer it before deleting your account so
the remaining members keep an owner. Invoices already issued are never edited or deleted by an
account deletion.

## What is kept, and for how long

| Data                                                                     | Retained                                                                         |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Profile, sessions, sign-in accounts, preferences                         | Until you delete your account (sessions also expire on their own)                |
| Workspace content (clients, projects, tasks, tags, time entries, rates)  | Until you delete the record, the workspace, or your account                      |
| Time entries linked to an issued invoice                                 | With the invoice, as its provenance; only the account's personal data is removed |
| Invoices (issued, void and draft), their lines and computation snapshots | Ten years in Italy (see below), or the period local law requires                 |
| Invoice numbering counters                                               | With the workspace's invoices, so numbering stays gapless                        |
| Audit log                                                                | As long as the records it describes; the actor is anonymized to `null`           |
| Backups                                                                  | Per the operator's rotation; self-hosters configure and purge their own backups  |

### Why invoices are kept

The right to erasure is not absolute. The GDPR requires personal data to be erased when there is
no good reason to keep it, but it expressly does not apply when processing is necessary to comply
with a legal obligation ([Article 17(3)(b)](https://eur-lex.europa.eu/eli/reg/2016/679/oj)). In
Italy, invoices and accounting records must be kept for **ten years**:

- **Article 2220 of the Italian Civil Code** requires accounting records to be kept for ten years
  from the last registration.
- **Article 39 of DPR 633/1972** requires VAT invoices and records to be kept for ten years.

Fairhour therefore keeps the invoice, its lines and its immutable computation snapshot, but
removes the account's identifying data. For other countries, or for the generic tax pack, follow
the retention period that local tax and accounting law sets; the self-hosted operator is the data
controller and chooses it.

## Your rights

The export covers the GDPR rights of access and portability (Articles 15 and 20); deletion covers
the right to erasure (Article 17), limited by the legal obligations above. For a request the
interface does not cover, contact the operator of the Fairhour instance you use. Because Fairhour
can be self-hosted, the person or organisation running your instance is the data controller.

## Self-hosters

You run the database, so you own the retention policy. At minimum:

- keep issued invoices for the period your jurisdiction requires before deleting a workspace;
- make backups expire on a schedule you can explain, because a deleted row can survive in a
  backup for as long as that backup is kept;
- document any period longer than the default in your own privacy notice.

The API implements the export format and the deletion policy for the signed-in user; the data
layer performs the transactional erase and keeps the invoice records. The account screen currently
shows the profile and passkeys only, so export and deletion are reached through the account API
(the export is the `gdpr.exportData` procedure and deletion needs the confirmation `DELETE`).
