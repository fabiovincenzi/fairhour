---
title: Workspaces and roles
description: How workspaces, members, invitations and the four roles (owner, admin, member, viewer) work in Fairhour.
sidebar:
  order: 6
---

Everything in Fairhour (clients, projects, time entries, invoices) belongs to a **workspace**. You
can belong to several workspaces, with a different role in each. Your first sign-in creates a
personal workspace where you are the owner.

## Roles

| Action                                                     | Owner | Admin | Member | Viewer |
| ---------------------------------------------------------- | :---: | :---: | :----: | :----: |
| See the workspace, clients, projects and tasks             |  ✅   |  ✅   |   ✅   |   ✅   |
| Rename the workspace, change its time zone and locale      |  ✅   |  ✅   |        |        |
| Billing settings: default currency, tax profile, numbering |  ✅   |       |        |        |
| Archive or delete the workspace                            |  ✅   |       |        |        |
| See members and pending invitations                        |  ✅   |  ✅   |   ✅   |   ✅   |
| Invite members, change or remove admins, members, viewers  |  ✅   |  ✅   |        |        |
| Grant, change or remove the owner role                     |  ✅   |       |        |        |
| Create and edit clients, projects and tasks                |  ✅   |  ✅   |        |        |
| Track and edit your own time                               |  ✅   |  ✅   |   ✅   |        |
| Edit other members' time                                   |  ✅   |  ✅   |        |        |
| Read reports and exports                                   |  ✅   |  ✅   |   ✅   |   ✅   |

A workspace always keeps at least one owner: the last owner cannot be removed or demoted. Make
someone else an owner first. Saving invoices and changing the tax profile need the billing
permission (owners); managing webhooks needs the workspace update permission (owners and admins),
and each member manages their own API tokens; see [workspace settings](/fairhour/guides/workspace-settings/).

For developers, this table is `PERMISSION_MATRIX` in `packages/api/src/permissions.ts`, the only
place roles are checked. Tenant-scoped API procedures declare the action they need with
`permittedProcedure("…")`.

## Invitations

Owners and admins invite people by email, with a role. Only owners can invite another owner.

- The link is valid for seven days by default, and for at most thirty.
- The invitation can only be accepted by someone signed in with the invited email address.
- A link works once. Inviting the same address again replaces the earlier link, and a pending
  invitation can be revoked.
- Fairhour stores only a hash of the link's token, never the token itself.

## Switching workspace

Requests act in the workspace named by the `x-fairhour-workspace` header or the
`fairhour_workspace` cookie, as long as you are a member of it. Otherwise they use your oldest
workspace.

## Audit log

Changes to time entries, rates, tax profiles and invoices are written to an audit log with the
actor, the action and the before/after diff. Account deletion keeps the history but anonymizes the
actor ([data export and retention](/fairhour/guides/data-retention/)).
