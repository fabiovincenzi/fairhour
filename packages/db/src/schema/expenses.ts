import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  unique,
} from "drizzle-orm/pg-core";
import { clients } from "./clients.ts";
import { projects } from "./projects.ts";
import { tasks } from "./tasks.ts";
import { workspaces } from "./workspaces.ts";
import {
  archiveColumns,
  auditColumns,
  currencyCode,
  decimal,
  minorUnits,
  optionalParentKey,
  primaryId,
  tenantKey,
} from "./_columns.ts";

export const expenses = pgTable(
  "expenses",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    clientId: optionalParentKey("client_id"),
    projectId: optionalParentKey("project_id"),
    taskId: optionalParentKey("task_id"),
    kind: text().notNull(),
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    description: text().notNull(),
    quantity: decimal("quantity", 20, 8).notNull().default("1"),
    unit: text().notNull(),
    unitPriceAmount: decimal("unit_price_amount", 20, 8).notNull(),
    unitPriceCurrency: currencyCode("unit_price_currency").notNull(),
    amountMinor: minorUnits("amount_minor").notNull(),
    amountCurrency: currencyCode("amount_currency").notNull(),
    billable: boolean().notNull().default(true),
    notes: text(),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    foreignKey({
      name: "expenses_workspace_client_fk",
      columns: [t.workspaceId, t.clientId],
      foreignColumns: [clients.workspaceId, clients.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "expenses_workspace_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "expenses_workspace_project_task_fk",
      columns: [t.workspaceId, t.projectId, t.taskId],
      foreignColumns: [tasks.workspaceId, tasks.projectId, tasks.id],
    }).onDelete("restrict"),
    check(
      "expenses_kind_valid",
      sql`${t.kind} IN ('expense', 'reimbursement', 'goods', 'mileage')`,
    ),
    check("expenses_unit_valid", sql`${t.unit} IN ('item', 'km')`),
    check(
      "expenses_kind_unit_consistent",
      sql`(${t.kind} = 'mileage' AND ${t.unit} = 'km') OR (${t.kind} <> 'mileage' AND ${t.unit} = 'item')`,
    ),
    check(
      "expenses_amounts_valid",
      sql`${t.quantity} >= 0 AND ${t.unitPriceAmount} >= 0 AND ${t.amountMinor} >= 0`,
    ),
    check("expenses_task_requires_project", sql`${t.taskId} IS NULL OR ${t.projectId} IS NOT NULL`),
    check("expenses_currencies_match", sql`${t.amountCurrency} = ${t.unitPriceCurrency}`),
    check(
      "expenses_currencies_format",
      sql`${t.amountCurrency} ~ '^[A-Z]{3}$' AND ${t.unitPriceCurrency} ~ '^[A-Z]{3}$'`,
    ),
    unique("expenses_workspace_id_id_unique").on(t.workspaceId, t.id),
    index("expenses_workspace_spent_on_idx").on(t.workspaceId, t.spentOn),
    index("expenses_workspace_project_spent_on_idx").on(t.workspaceId, t.projectId, t.spentOn),
    index("expenses_workspace_client_spent_on_idx").on(t.workspaceId, t.clientId, t.spentOn),
    index("expenses_workspace_archived_idx").on(t.workspaceId, t.archivedAt),
  ],
);
