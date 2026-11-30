import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces.ts";
import {
  archiveColumns,
  auditColumns,
  createdAt,
  parentKey,
  primaryId,
  tenantKey,
} from "./_columns.ts";

export const webhooks = pgTable(
  "webhooks",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    name: text(),
    url: text().notNull(),
    secretCiphertext: text("secret_ciphertext").notNull(),
    events: text().array().notNull(),
    active: boolean().notNull().default(true),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    check("webhooks_events_present", sql`cardinality(${t.events}) > 0`),
    unique("webhooks_workspace_id_id_unique").on(t.workspaceId, t.id),
    index("webhooks_workspace_active_archived_idx").on(t.workspaceId, t.active, t.archivedAt),
  ],
);

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    webhookId: parentKey("webhook_id"),
    event: text().notNull(),
    payload: jsonb().notNull(),
    status: text().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    responseStatus: integer("response_status"),
    responseExcerpt: text("response_excerpt"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "webhook_deliveries_workspace_webhook_fk",
      columns: [t.workspaceId, t.webhookId],
      foreignColumns: [webhooks.workspaceId, webhooks.id],
    }).onDelete("cascade"),
    check(
      "webhook_deliveries_status_valid",
      sql`${t.status} IN ('pending', 'delivering', 'succeeded', 'failed')`,
    ),
    check("webhook_deliveries_attempts_valid", sql`${t.attempts} >= 0`),
    unique("webhook_deliveries_workspace_id_id_unique").on(t.workspaceId, t.id),
    index("webhook_deliveries_workspace_webhook_created_idx").on(
      t.workspaceId,
      t.webhookId,
      t.createdAt.desc(),
    ),
    index("webhook_deliveries_pending_next_attempt_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
  ],
);
