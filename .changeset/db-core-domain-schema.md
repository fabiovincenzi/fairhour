---
"@fairhour/db": minor
---

Add the core domain schema and its first migration: workspaces and memberships, clients, projects,
tasks, tags, time entries with tag and invoice provenance, rates, budgets, expenses, tax profiles,
invoices with their immutable computation snapshots, audit log, share links, API tokens, webhooks
and the Better Auth tables. Tenant tables enforce composite foreign keys and the database enforces
one running timer per user, immutable issued invoices and an append-only audit log.
