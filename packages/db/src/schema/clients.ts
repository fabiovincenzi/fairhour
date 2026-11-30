import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces.ts";
import {
  archiveColumns,
  auditColumns,
  currencyCode,
  decimal,
  minorUnits,
  primaryId,
  tenantKey,
} from "./_columns.ts";

export const clients = pgTable(
  "clients",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    name: text().notNull(),
    legalName: text("legal_name"),
    kind: text().notNull().default("business"),
    country: char({ length: 2 }).notNull(),
    vatId: text("vat_id"),
    taxCode: text("tax_code"),
    email: text(),
    phone: text(),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    postalCode: text("postal_code"),
    city: text(),
    province: text(),
    pec: text(),
    sdiCode: text("sdi_code"),
    isWithholdingAgent: boolean("is_withholding_agent").notNull().default(false),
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
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    notes: text(),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    check(
      "clients_kind_valid",
      sql`${t.kind} IN ('business', 'individual', 'public-administration')`,
    ),
    check("clients_billing_mode_valid", sql`${t.billingMode} IN ('hourly', 'fixed', 'day-rate')`),
    check("clients_rounding_kind_valid", sql`${t.roundingKind} IN ('none', 'step')`),
    check("clients_rounding_scope_valid", sql`${t.roundingScope} IN ('entry', 'line')`),
    check(
      "clients_rounding_minutes_valid",
      sql`${t.roundingMinutes} IS NULL OR ${t.roundingMinutes} IN (6, 15, 30)`,
    ),
    check(
      "clients_rounding_direction_valid",
      sql`${t.roundingDirection} IS NULL OR ${t.roundingDirection} IN ('up', 'nearest', 'down')`,
    ),
    check("clients_currency_format", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "clients_fixed_amount_currency_format",
      sql`${t.fixedAmountCurrency} IS NULL OR ${t.fixedAmountCurrency} ~ '^[A-Z]{3}$'`,
    ),
    check("clients_country_format", sql`${t.country} ~ '^[A-Z]{2}$'`),
    check("clients_payment_terms_days_valid", sql`${t.paymentTermsDays} >= 0`),
    check(
      "clients_fixed_amount_pair",
      sql`(${t.fixedAmountMinor} IS NULL) = (${t.fixedAmountCurrency} IS NULL)`,
    ),
    check(
      "clients_fixed_amount_required",
      sql`${t.billingMode} <> 'fixed' OR ${t.fixedAmountMinor} IS NOT NULL`,
    ),
    check(
      "clients_day_rate_hours_required",
      sql`${t.billingMode} <> 'day-rate' OR (${t.hoursPerDay} > 0 AND ${t.halfDayMaxHours} > 0)`,
    ),
    check(
      "clients_rounding_step_complete",
      sql`${t.roundingKind} <> 'step' OR (${t.roundingMinutes} IS NOT NULL AND ${t.roundingDirection} IS NOT NULL)`,
    ),
    unique("clients_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("clients_workspace_name_unique")
      .on(t.workspaceId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL`),
    index("clients_workspace_archived_name_idx").on(t.workspaceId, t.archivedAt, t.name),
    index("clients_workspace_email_idx").on(t.workspaceId, t.email),
  ],
);
