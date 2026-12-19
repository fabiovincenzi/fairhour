import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { clients } from "./clients.ts";
import { expenses } from "./expenses.ts";
import { projects } from "./projects.ts";
import { tasks } from "./tasks.ts";
import { taxProfiles } from "./tax-profiles.ts";
import { timeEntries } from "./time-entries.ts";
import { workspaces } from "./workspaces.ts";
import {
  auditColumns,
  createdAt,
  currencyCode,
  decimal,
  emptyJsonObject,
  minorUnits,
  optionalParentKey,
  parentKey,
  primaryId,
  tenantKey,
  updatedAt,
} from "./_columns.ts";

export const invoices = pgTable(
  "invoices",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    clientId: parentKey("client_id"),
    taxProfileId: optionalParentKey("tax_profile_id"),
    status: text().notNull().default("draft"),
    documentKind: text("document_kind").notNull().default("invoice"),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    periodFrom: date("period_from", { mode: "string" }),
    periodTo: date("period_to", { mode: "string" }),
    currency: currencyCode().notNull(),
    number: text(),
    numberYear: integer("number_year"),
    numberSequence: integer("number_sequence"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    clientSnapshot: jsonb("client_snapshot").notNull().default(emptyJsonObject()),
    notes: text(),
    paymentTermsDays: integer("payment_terms_days"),
    dueDate: date("due_date", { mode: "string" }),
    subtotalMinor: minorUnits("subtotal_minor"),
    taxTotalMinor: minorUnits("tax_total_minor"),
    withholdingTotalMinor: minorUnits("withholding_total_minor"),
    totalMinor: minorUnits("total_minor"),
    netPayableMinor: minorUnits("net_payable_minor"),
    computationJson: jsonb("computation_json"),
    computationFormattedJson: jsonb("computation_formatted_json"),
    computationHash: char("computation_hash", { length: 64 }),
    packId: text("pack_id"),
    packVersion: text("pack_version"),
    parametersId: text("parameters_id"),
    parametersEffectiveFrom: date("parameters_effective_from", { mode: "string" }),
    computedAt: timestamp("computed_at", { withTimezone: true }),
    ...auditColumns(),
    issuedBy: text("issued_by").references(() => users.id, { onDelete: "set null" }),
    voidedBy: text("voided_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    foreignKey({
      name: "invoices_workspace_client_fk",
      columns: [t.workspaceId, t.clientId],
      foreignColumns: [clients.workspaceId, clients.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "invoices_workspace_tax_profile_fk",
      columns: [t.workspaceId, t.taxProfileId],
      foreignColumns: [taxProfiles.workspaceId, taxProfiles.id],
    }).onDelete("restrict"),
    check("invoices_status_valid", sql`${t.status} IN ('draft', 'issued', 'void')`),
    check("invoices_document_kind_valid", sql`${t.documentKind} IN ('invoice', 'credit-note')`),
    check("invoices_period_pair", sql`(${t.periodFrom} IS NULL) = (${t.periodTo} IS NULL)`),
    check(
      "invoices_period_order",
      sql`${t.periodFrom} IS NULL OR ${t.periodTo} >= ${t.periodFrom}`,
    ),
    check(
      "invoices_payment_terms_valid",
      sql`${t.paymentTermsDays} IS NULL OR ${t.paymentTermsDays} >= 0`,
    ),
    check(
      "invoices_number_pair",
      sql`(${t.number} IS NULL) = (${t.numberYear} IS NULL) AND (${t.number} IS NULL) = (${t.numberSequence} IS NULL)`,
    ),
    check(
      "invoices_number_year_valid",
      sql`${t.numberYear} IS NULL OR ${t.numberYear} BETWEEN 1900 AND 9999`,
    ),
    check(
      "invoices_number_sequence_valid",
      sql`${t.numberSequence} IS NULL OR ${t.numberSequence} > 0`,
    ),
    check("invoices_currency_format", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "invoices_issue_complete",
      sql`${t.status} = 'draft' OR (
        ${t.number} IS NOT NULL AND ${t.issuedAt} IS NOT NULL AND
        ${t.computationJson} IS NOT NULL AND ${t.computationFormattedJson} IS NOT NULL AND
        ${t.computationHash} IS NOT NULL AND ${t.packId} IS NOT NULL AND
        ${t.packVersion} IS NOT NULL AND ${t.subtotalMinor} IS NOT NULL AND
        ${t.taxTotalMinor} IS NOT NULL AND ${t.withholdingTotalMinor} IS NOT NULL AND
        ${t.totalMinor} IS NOT NULL AND ${t.netPayableMinor} IS NOT NULL
      )`,
    ),
    check(
      "invoices_void_complete",
      sql`${t.status} <> 'void' OR (${t.voidedAt} IS NOT NULL AND ${t.voidReason} IS NOT NULL)`,
    ),
    check(
      "invoices_totals_valid",
      sql`(${t.subtotalMinor} IS NULL OR ${t.subtotalMinor} >= 0) AND
          (${t.taxTotalMinor} IS NULL OR ${t.taxTotalMinor} >= 0) AND
          (${t.withholdingTotalMinor} IS NULL OR ${t.withholdingTotalMinor} >= 0) AND
          (${t.totalMinor} IS NULL OR ${t.totalMinor} >= 0) AND
          (${t.netPayableMinor} IS NULL OR ${t.netPayableMinor} >= 0)`,
    ),
    unique("invoices_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("invoices_workspace_number_unique")
      .on(t.workspaceId, t.number)
      .where(sql`${t.number} IS NOT NULL`),
    uniqueIndex("invoices_workspace_year_sequence_unique")
      .on(t.workspaceId, t.documentKind, t.numberYear, t.numberSequence)
      .where(sql`${t.number} IS NOT NULL`),
    index("invoices_workspace_status_issue_date_idx").on(
      t.workspaceId,
      t.status,
      t.issueDate.desc(),
    ),
    index("invoices_workspace_client_issue_date_idx").on(
      t.workspaceId,
      t.clientId,
      t.issueDate.desc(),
    ),
  ],
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    invoiceId: parentKey("invoice_id"),
    position: integer().notNull(),
    kind: text().notNull(),
    projectId: optionalParentKey("project_id"),
    taskId: optionalParentKey("task_id"),
    expenseId: optionalParentKey("expense_id"),
    description: text().notNull(),
    quantity: decimal("quantity", 20, 8).notNull(),
    unit: text().notNull(),
    unitPriceAmount: decimal("unit_price_amount", 20, 8).notNull(),
    unitPriceCurrency: currencyCode("unit_price_currency").notNull(),
    treatmentKind: text("treatment_kind").notNull().default("standard"),
    treatmentRate: decimal("treatment_rate", 9, 6),
    treatmentReference: text("treatment_reference"),
    amountMinor: minorUnits("amount_minor").notNull(),
    amountCurrency: currencyCode("amount_currency").notNull(),
    ...auditColumns(),
  },
  (t) => [
    foreignKey({
      name: "invoice_lines_workspace_invoice_fk",
      columns: [t.workspaceId, t.invoiceId],
      foreignColumns: [invoices.workspaceId, invoices.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoice_lines_workspace_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "invoice_lines_workspace_project_task_fk",
      columns: [t.workspaceId, t.projectId, t.taskId],
      foreignColumns: [tasks.workspaceId, tasks.projectId, tasks.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "invoice_lines_workspace_expense_fk",
      columns: [t.workspaceId, t.expenseId],
      foreignColumns: [expenses.workspaceId, expenses.id],
    }).onDelete("restrict"),
    check("invoice_lines_position_valid", sql`${t.position} >= 0`),
    check(
      "invoice_lines_kind_valid",
      sql`${t.kind} IN ('service', 'expense', 'reimbursement', 'mileage', 'goods')`,
    ),
    check("invoice_lines_unit_valid", sql`${t.unit} IN ('hour', 'day', 'km', 'item', 'lump-sum')`),
    check(
      "invoice_lines_treatment_kind_valid",
      sql`${t.treatmentKind} IN ('standard', 'rate', 'exempt', 'out-of-scope', 'excluded')`,
    ),
    check(
      "invoice_lines_treatment_rate_pair",
      sql`(${t.treatmentKind} = 'rate') = (${t.treatmentRate} IS NOT NULL)`,
    ),
    check(
      "invoice_lines_amounts_valid",
      sql`${t.quantity} >= 0 AND ${t.unitPriceAmount} >= 0 AND ${t.amountMinor} >= 0`,
    ),
    check(
      "invoice_lines_task_requires_project",
      sql`${t.taskId} IS NULL OR ${t.projectId} IS NOT NULL`,
    ),
    check("invoice_lines_currencies_match", sql`${t.amountCurrency} = ${t.unitPriceCurrency}`),
    check(
      "invoice_lines_currencies_format",
      sql`${t.amountCurrency} ~ '^[A-Z]{3}$' AND ${t.unitPriceCurrency} ~ '^[A-Z]{3}$'`,
    ),
    unique("invoice_lines_workspace_id_id_unique").on(t.workspaceId, t.id),
    unique("invoice_lines_invoice_position_unique").on(t.invoiceId, t.position),
    index("invoice_lines_workspace_invoice_position_idx").on(
      t.workspaceId,
      t.invoiceId,
      t.position,
    ),
    index("invoice_lines_workspace_project_idx").on(t.workspaceId, t.projectId),
  ],
);

export const invoiceLineEntries = pgTable(
  "invoice_line_entries",
  {
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    invoiceLineId: parentKey("invoice_line_id"),
    timeEntryId: parentKey("time_entry_id"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.invoiceLineId, t.timeEntryId] }),
    foreignKey({
      name: "invoice_line_entries_workspace_line_fk",
      columns: [t.workspaceId, t.invoiceLineId],
      foreignColumns: [invoiceLines.workspaceId, invoiceLines.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoice_line_entries_workspace_time_entry_fk",
      columns: [t.workspaceId, t.timeEntryId],
      foreignColumns: [timeEntries.workspaceId, timeEntries.id],
    }).onDelete("restrict"),
    index("invoice_line_entries_workspace_time_entry_idx").on(t.workspaceId, t.timeEntryId),
  ],
);

export const invoiceNumberCounters = pgTable(
  "invoice_number_counters",
  {
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    documentKind: text("document_kind").notNull(),
    year: integer().notNull(),
    lastSequence: integer("last_sequence").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.documentKind, t.year] }),
    check(
      "invoice_number_counters_document_kind_valid",
      sql`${t.documentKind} IN ('invoice', 'credit-note')`,
    ),
    check("invoice_number_counters_year_valid", sql`${t.year} BETWEEN 1900 AND 9999`),
    check("invoice_number_counters_last_sequence_valid", sql`${t.lastSequence} >= 0`),
  ],
);
