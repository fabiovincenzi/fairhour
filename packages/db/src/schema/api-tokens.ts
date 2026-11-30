import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { workspaces } from "./workspaces.ts";
import { emptyTextArray, primaryId, tenantKey, timestamps } from "./_columns.ts";

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    scopes: text().array().notNull().default(emptyTextArray()),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    check("api_tokens_scopes_valid", sql`${t.scopes} <@ ARRAY['read', 'write']::text[]`),
    unique("api_tokens_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("api_tokens_token_hash_unique").on(t.tokenHash),
    index("api_tokens_workspace_user_idx").on(t.workspaceId, t.userId),
    index("api_tokens_token_hash_idx").on(t.tokenHash),
  ],
);
