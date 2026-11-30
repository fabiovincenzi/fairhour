import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { archiveColumns, auditColumns, emptyJsonObject, primaryId, tenantKey } from "./_columns.ts";

export const workspaces = pgTable(
  "workspaces",
  {
    id: primaryId(),
    name: text().notNull(),
    slug: text().notNull(),
    defaultCurrency: char("default_currency", { length: 3 }).notNull().default("EUR"),
    defaultTimeZone: text("default_time_zone").notNull().default("UTC"),
    defaultLocale: text("default_locale").notNull().default("en"),
    settings: jsonb().notNull().default(emptyJsonObject()),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    check("workspaces_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("workspaces_settings_object", sql`jsonb_typeof(${t.settings}) = 'object'`),
    check("workspaces_currency_format", sql`${t.defaultCurrency} ~ '^[A-Z]{3}$'`),
    check("workspaces_locale_supported", sql`${t.defaultLocale} IN ('en', 'it')`),
    uniqueIndex("workspaces_slug_unique").on(t.slug),
    index("workspaces_archived_at_idx").on(t.archivedAt),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text().notNull(),
    ...auditColumns(),
  },
  (t) => [
    check("memberships_role_valid", sql`${t.role} IN ('owner', 'admin', 'member', 'viewer')`),
    unique("memberships_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("memberships_workspace_user_unique").on(t.workspaceId, t.userId),
    index("memberships_user_id_idx").on(t.userId),
    index("memberships_workspace_role_idx").on(t.workspaceId, t.role),
  ],
);

export const workspaceInvitations = pgTable(
  "workspace_invitations",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    email: text().notNull(),
    role: text().notNull(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...auditColumns(),
  },
  (t) => [
    check(
      "workspace_invitations_role_valid",
      sql`${t.role} IN ('owner', 'admin', 'member', 'viewer')`,
    ),
    unique("workspace_invitations_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("workspace_invitations_token_hash_unique").on(t.tokenHash),
    uniqueIndex("workspace_invitations_pending_email_unique")
      .on(t.workspaceId, t.email)
      .where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    index("workspace_invitations_workspace_expires_idx").on(t.workspaceId, t.expiresAt),
  ],
);
