import type { Database } from "../client.ts";
import { users } from "../schema/auth.ts";
import { budgets } from "../schema/budgets.ts";
import { clients } from "../schema/clients.ts";
import { expenses } from "../schema/expenses.ts";
import { invoiceLines, invoices } from "../schema/invoices.ts";
import { projects } from "../schema/projects.ts";
import { rates } from "../schema/rates.ts";
import { tags } from "../schema/tags.ts";
import { tasks } from "../schema/tasks.ts";
import { taxProfiles } from "../schema/tax-profiles.ts";
import { timeEntries, timeEntryTags } from "../schema/time-entries.ts";
import { memberships, workspaces } from "../schema/workspaces.ts";
import { buildDemoSeedData } from "./demo-data.ts";

/** Counts of the demo rows written by one seed run. */
export interface DemoSeedSummary {
  readonly workspaces: number;
  readonly users: number;
  readonly clients: number;
  readonly projects: number;
  readonly timeEntries: number;
  readonly budgets: number;
  readonly invoices: number;
}

/**
 * Insert the deterministic demo dataset in one transaction. Every row has a stable id and stable
 * timestamps, and conflicts are ignored, so running the seed again is a no-op: no duplicates, no
 * rewrites, no changed `updated_at`.
 */
export async function seedDemoData(db: Database): Promise<DemoSeedSummary> {
  const data = buildDemoSeedData();

  await db.transaction(async (tx) => {
    await tx
      .insert(users)
      .values([...data.users])
      .onConflictDoNothing();
    await tx
      .insert(workspaces)
      .values([...data.workspaces])
      .onConflictDoNothing();
    await tx
      .insert(memberships)
      .values([...data.memberships])
      .onConflictDoNothing();
    await tx
      .insert(taxProfiles)
      .values([...data.taxProfiles])
      .onConflictDoNothing();
    await tx
      .insert(tags)
      .values([...data.tags])
      .onConflictDoNothing();
    await tx
      .insert(clients)
      .values([...data.clients])
      .onConflictDoNothing();
    await tx
      .insert(projects)
      .values([...data.projects])
      .onConflictDoNothing();
    await tx
      .insert(tasks)
      .values([...data.tasks])
      .onConflictDoNothing();
    await tx
      .insert(rates)
      .values([...data.rates])
      .onConflictDoNothing();
    await tx
      .insert(budgets)
      .values([...data.budgets])
      .onConflictDoNothing();
    await tx
      .insert(expenses)
      .values([...data.expenses])
      .onConflictDoNothing();
    await tx
      .insert(timeEntries)
      .values([...data.timeEntries])
      .onConflictDoNothing();
    await tx
      .insert(timeEntryTags)
      .values([...data.timeEntryTags])
      .onConflictDoNothing();
    await tx
      .insert(invoices)
      .values([...data.invoices])
      .onConflictDoNothing();
    await tx
      .insert(invoiceLines)
      .values([...data.invoiceLines])
      .onConflictDoNothing();
  });

  return {
    workspaces: data.workspaces.length,
    users: data.users.length,
    clients: data.clients.length,
    projects: data.projects.length,
    timeEntries: data.timeEntries.length,
    budgets: data.budgets.length,
    invoices: data.invoices.length,
  };
}
