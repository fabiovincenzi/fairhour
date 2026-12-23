import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "./index.ts";

describe("core domain schema", () => {
  it("exports every table with its snake_case name", () => {
    const tables = [
      schema.users,
      schema.sessions,
      schema.accounts,
      schema.verifications,
      schema.passkeys,
      schema.workspaces,
      schema.memberships,
      schema.workspaceInvitations,
      schema.clients,
      schema.projects,
      schema.tasks,
      schema.tags,
      schema.timeEntries,
      schema.timeEntryTags,
      schema.rates,
      schema.budgets,
      schema.expenses,
      schema.taxProfiles,
      schema.invoices,
      schema.invoiceLines,
      schema.invoiceLineEntries,
      schema.invoiceNumberCounters,
      schema.auditLog,
      schema.shareLinks,
      schema.apiTokens,
      schema.webhooks,
      schema.webhookDeliveries,
    ];

    const configs = tables.map((table) => getTableConfig(table));
    expect(configs.every((config) => config.columns.length > 0)).toBe(true);
    expect(
      configs.flatMap((config) => config.foreignKeys.map((foreignKey) => foreignKey.getName())),
    ).not.toHaveLength(0);
    expect(
      configs.flatMap((config) =>
        config.uniqueConstraints.map((constraint) => constraint.getName()),
      ),
    ).not.toHaveLength(0);

    expect(tables.map((table) => getTableName(table))).toEqual([
      "users",
      "sessions",
      "accounts",
      "verifications",
      "passkeys",
      "workspaces",
      "memberships",
      "workspace_invitations",
      "clients",
      "projects",
      "tasks",
      "tags",
      "time_entries",
      "time_entry_tags",
      "rates",
      "budgets",
      "expenses",
      "tax_profiles",
      "invoices",
      "invoice_lines",
      "invoice_line_entries",
      "invoice_number_counters",
      "audit_log",
      "share_links",
      "api_tokens",
      "webhooks",
      "webhook_deliveries",
    ]);
  });

  it("keeps money as bigint minor units and decimals as strings", () => {
    expect(schema.clients.fixedAmountMinor.dataType).toBe("bigint");
    expect(schema.clients.fixedAmountCurrency.dataType).toBe("string");
    expect(schema.rates.amount.dataType).toBe("string");
    expect(schema.rates.amount.columnType).toBe("PgNumeric");
    expect(schema.timeEntries.durationSeconds.dataType).toBe("bigint");
    expect(schema.timeEntries.startedAt.columnType).toBe("PgTimestamp");
  });
});
