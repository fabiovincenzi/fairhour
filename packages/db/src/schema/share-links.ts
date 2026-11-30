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
import { workspaces } from "./workspaces.ts";
import { primaryId, tenantKey, timestamps } from "./_columns.ts";

export const shareLinks = pgTable(
  "share_links",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    params: jsonb().notNull(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    check("share_links_kind_valid", sql`${t.kind} IN ('report')`),
    check("share_links_params_object", sql`jsonb_typeof(${t.params}) = 'object'`),
    unique("share_links_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("share_links_token_hash_unique").on(t.tokenHash),
    index("share_links_workspace_created_idx").on(t.workspaceId, t.createdAt.desc()),
    index("share_links_expires_idx")
      .on(t.expiresAt)
      .where(sql`${t.revokedAt} IS NULL`),
  ],
);
