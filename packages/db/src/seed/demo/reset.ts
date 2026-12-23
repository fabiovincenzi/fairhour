import { sql } from "drizzle-orm";
import { getTableName } from "drizzle-orm";
import type { Database } from "../../client.ts";
import {
  accounts,
  apiTokens,
  auditLog,
  budgets,
  clients,
  expenses,
  invoiceLineEntries,
  invoiceLines,
  invoiceNumberCounters,
  invoices,
  memberships,
  passkeys,
  projects,
  rates,
  sessions,
  shareLinks,
  tags,
  tasks,
  taxProfiles,
  timeEntries,
  timeEntryTags,
  users,
  verifications,
  webhookDeliveries,
  webhooks,
  workspaceInvitations,
  workspaces,
} from "../../schema/index.ts";
import { seedDemoData, type DemoSeedSummary } from "../seed.ts";
import { parseDemoMode } from "./mode.ts";

/**
 * Every application table in the public schema, in the order the schema modules export them.
 * The migration journal lives in the `drizzle` schema, so truncating these never touches the
 * applied migrations.
 */
const APPLICATION_TABLES = [
  accounts,
  apiTokens,
  auditLog,
  budgets,
  clients,
  expenses,
  invoiceLineEntries,
  invoiceLines,
  invoiceNumberCounters,
  invoices,
  memberships,
  passkeys,
  projects,
  rates,
  sessions,
  shareLinks,
  tags,
  tasks,
  taxProfiles,
  timeEntries,
  timeEntryTags,
  users,
  verifications,
  webhookDeliveries,
  webhooks,
  workspaceInvitations,
  workspaces,
] as const;

/**
 * Empty the application tables and write the deterministic demo dataset again. This is the nightly
 * reset of a public demo: all visitor accounts, sessions and records disappear and the three demo
 * workspaces come back. It refuses to run unless `DEMO_MODE=true`, so pointing it at a real
 * installation fails instead of deleting its data.
 */
export async function resetDemoData(
  db: Database,
  source: Record<string, string | undefined> = process.env,
): Promise<DemoSeedSummary> {
  if (!parseDemoMode(source)) {
    throw new Error("Refusing to reset the database: set DEMO_MODE=true for a public demo");
  }

  const tableList = APPLICATION_TABLES.map((table) => `"${getTableName(table)}"`).join(", ");
  await db.execute(sql.raw(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`));
  return seedDemoData(db);
}
