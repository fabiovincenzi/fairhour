import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { clients } from "./clients.ts";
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

export const projects = pgTable(
  "projects",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    clientId: parentKey("client_id"),
    name: text().notNull(),
    code: text(),
    description: text(),
    currency: currencyCode().notNull(),
    billingMode: text("billing_mode").notNull().default("hourly"),
    fixedAmountMinor: minorUnits("fixed_amount_minor"),
    fixedAmountCurrency: currencyCode("fixed_amount_currency"),
    hoursPerDay: decimal("hours_per_day", 8, 4),
    halfDayMaxHours: decimal("half_day_max_hours", 8, 4),
    roundingKind: text("rounding_kind").notNull().default("none"),
    roundingMinutes: smallint("rounding_minutes"),
    roundingDirection: text("rounding_direction"),
    roundingScope: text("rounding_scope").notNull().default("entry"),
    isBillable: boolean("is_billable").notNull().default(true),
    color: text(),
    startsOn: date("starts_on", { mode: "string" }),
    endsOn: date("ends_on", { mode: "string" }),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    foreignKey({
      name: "projects_workspace_client_fk",
      columns: [t.workspaceId, t.clientId],
      foreignColumns: [clients.workspaceId, clients.id],
    }).onDelete("restrict"),
    check("projects_billing_mode_valid", sql`${t.billingMode} IN ('hourly', 'fixed', 'day-rate')`),
    check("projects_rounding_kind_valid", sql`${t.roundingKind} IN ('none', 'step')`),
    check("projects_rounding_scope_valid", sql`${t.roundingScope} IN ('entry', 'line')`),
    check(
      "projects_rounding_minutes_valid",
      sql`${t.roundingMinutes} IS NULL OR ${t.roundingMinutes} IN (6, 15, 30)`,
    ),
    check(
      "projects_rounding_direction_valid",
      sql`${t.roundingDirection} IS NULL OR ${t.roundingDirection} IN ('up', 'nearest', 'down')`,
    ),
    check("projects_currency_format", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "projects_fixed_amount_currency_format",
      sql`${t.fixedAmountCurrency} IS NULL OR ${t.fixedAmountCurrency} ~ '^[A-Z]{3}$'`,
    ),
    check(
      "projects_fixed_amount_pair",
      sql`(${t.fixedAmountMinor} IS NULL) = (${t.fixedAmountCurrency} IS NULL)`,
    ),
    check(
      "projects_fixed_amount_required",
      sql`${t.billingMode} <> 'fixed' OR ${t.fixedAmountMinor} IS NOT NULL`,
    ),
    check(
      "projects_day_rate_hours_required",
      sql`${t.billingMode} <> 'day-rate' OR (${t.hoursPerDay} > 0 AND ${t.halfDayMaxHours} > 0)`,
    ),
    check(
      "projects_rounding_step_complete",
      sql`${t.roundingKind} <> 'step' OR (${t.roundingMinutes} IS NOT NULL AND ${t.roundingDirection} IS NOT NULL)`,
    ),
    check(
      "projects_dates_valid",
      sql`${t.startsOn} IS NULL OR ${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`,
    ),
    unique("projects_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("projects_workspace_client_name_unique")
      .on(t.workspaceId, t.clientId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL`),
    index("projects_workspace_client_archived_idx").on(t.workspaceId, t.clientId, t.archivedAt),
    index("projects_workspace_archived_name_idx").on(t.workspaceId, t.archivedAt, t.name),
  ],
);
