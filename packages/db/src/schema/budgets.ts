import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  pgTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { projects } from "./projects.ts";
import { workspaces } from "./workspaces.ts";
import {
  archiveColumns,
  auditColumns,
  currencyCode,
  decimal,
  minorUnits,
  parentKey,
  primaryId,
  tenantKey,
} from "./_columns.ts";

export const budgets = pgTable(
  "budgets",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: parentKey("project_id"),
    kind: text().notNull(),
    seconds: bigint({ mode: "bigint" }),
    amountMinor: minorUnits("amount_minor"),
    amountCurrency: currencyCode("amount_currency"),
    thresholds: decimal("thresholds", 6, 4)
      .array()
      .notNull()
      .default(sql`'{0.8000,1.0000}'::numeric(6,4)[]`),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    foreignKey({
      name: "budgets_workspace_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    check("budgets_kind_valid", sql`${t.kind} IN ('hours', 'amount')`),
    check("budgets_thresholds_present", sql`cardinality(${t.thresholds}) > 0`),
    check(
      "budgets_kind_fields_valid",
      sql`(
        (${t.kind} = 'hours' AND ${t.seconds} IS NOT NULL AND ${t.seconds} > 0 AND ${t.amountMinor} IS NULL AND ${t.amountCurrency} IS NULL) OR
        (${t.kind} = 'amount' AND ${t.amountMinor} IS NOT NULL AND ${t.amountMinor} > 0 AND ${t.amountCurrency} IS NOT NULL AND ${t.seconds} IS NULL)
      )`,
    ),
    check(
      "budgets_amount_currency_format",
      sql`${t.amountCurrency} IS NULL OR ${t.amountCurrency} ~ '^[A-Z]{3}$'`,
    ),
    unique("budgets_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("budgets_workspace_project_unique")
      .on(t.workspaceId, t.projectId)
      .where(sql`${t.archivedAt} IS NULL`),
    index("budgets_workspace_archived_idx").on(t.workspaceId, t.archivedAt),
  ],
);
