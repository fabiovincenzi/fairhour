import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { clients } from "./clients.ts";
import { projects } from "./projects.ts";
import { tasks } from "./tasks.ts";
import { workspaces } from "./workspaces.ts";
import {
  archiveColumns,
  auditColumns,
  currencyCode,
  decimal,
  optionalParentKey,
  primaryId,
  tenantKey,
} from "./_columns.ts";

export const rates = pgTable(
  "rates",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    scope: text().notNull(),
    clientId: optionalParentKey("client_id"),
    projectId: optionalParentKey("project_id"),
    taskId: optionalParentKey("task_id"),
    unit: text().notNull(),
    amount: decimal("amount", 20, 8).notNull(),
    currency: currencyCode().notNull(),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    foreignKey({
      name: "rates_workspace_client_fk",
      columns: [t.workspaceId, t.clientId],
      foreignColumns: [clients.workspaceId, clients.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "rates_workspace_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "rates_workspace_task_fk",
      columns: [t.workspaceId, t.taskId],
      foreignColumns: [tasks.workspaceId, tasks.id],
    }).onDelete("restrict"),
    check("rates_scope_valid", sql`${t.scope} IN ('workspace', 'client', 'project', 'task')`),
    check("rates_unit_valid", sql`${t.unit} IN ('hour', 'day')`),
    check("rates_amount_valid", sql`${t.amount} >= 0`),
    check("rates_currency_format", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "rates_exactly_one_target",
      sql`(
        (${t.scope} = 'workspace' AND ${t.clientId} IS NULL AND ${t.projectId} IS NULL AND ${t.taskId} IS NULL) OR
        (${t.scope} = 'client' AND ${t.clientId} IS NOT NULL AND ${t.projectId} IS NULL AND ${t.taskId} IS NULL) OR
        (${t.scope} = 'project' AND ${t.clientId} IS NULL AND ${t.projectId} IS NOT NULL AND ${t.taskId} IS NULL) OR
        (${t.scope} = 'task' AND ${t.clientId} IS NULL AND ${t.projectId} IS NULL AND ${t.taskId} IS NOT NULL)
      )`,
    ),
    unique("rates_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("rates_workspace_unit_unique")
      .on(t.workspaceId, t.unit)
      .where(sql`${t.scope} = 'workspace' AND ${t.archivedAt} IS NULL`),
    uniqueIndex("rates_workspace_client_unit_unique")
      .on(t.workspaceId, t.clientId, t.unit)
      .where(sql`${t.scope} = 'client' AND ${t.archivedAt} IS NULL`),
    uniqueIndex("rates_workspace_project_unit_unique")
      .on(t.workspaceId, t.projectId, t.unit)
      .where(sql`${t.scope} = 'project' AND ${t.archivedAt} IS NULL`),
    uniqueIndex("rates_workspace_task_unit_unique")
      .on(t.workspaceId, t.taskId, t.unit)
      .where(sql`${t.scope} = 'task' AND ${t.archivedAt} IS NULL`),
    index("rates_workspace_scope_archived_idx").on(t.workspaceId, t.scope, t.archivedAt),
  ],
);
