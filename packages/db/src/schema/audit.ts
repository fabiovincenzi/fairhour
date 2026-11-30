import { sql } from "drizzle-orm";
import { bigint, check, index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { workspaces } from "./workspaces.ts";
import { createdAt, tenantKey } from "./_columns.ts";

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint({ mode: "bigint" }).generatedAlwaysAsIdentity().primaryKey(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorKind: text("actor_kind").notNull().default("user"),
    action: text().notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    diff: jsonb().notNull(),
    requestId: text("request_id"),
    createdAt: createdAt(),
  },
  (t) => [
    check("audit_log_actor_kind_valid", sql`${t.actorKind} IN ('user', 'system', 'api_token')`),
    check("audit_log_diff_object", sql`jsonb_typeof(${t.diff}) = 'object'`),
    index("audit_log_workspace_entity_idx").on(
      t.workspaceId,
      t.entityType,
      t.entityId,
      t.createdAt.desc(),
    ),
    index("audit_log_workspace_created_idx").on(t.workspaceId, t.createdAt.desc()),
    index("audit_log_actor_created_idx").on(t.actorUserId, t.createdAt.desc()),
  ],
);
