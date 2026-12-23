import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedDemoData } from "../src/seed/seed.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";

let database: TestDatabase;

const TABLE_NAMES = [
  "users",
  "workspaces",
  "memberships",
  "tax_profiles",
  "tags",
  "clients",
  "projects",
  "tasks",
  "rates",
  "budgets",
  "expenses",
  "time_entries",
  "time_entry_tags",
  "invoices",
  "invoice_lines",
] as const;

type TableName = (typeof TABLE_NAMES)[number];
type FingerprintRow = Record<TableName, string>;

async function fingerprints(): Promise<FingerprintRow> {
  const columns = TABLE_NAMES.map(
    (table) =>
      `(select md5(string_agg(row_text, '|' order by row_text)) from (select t::text as row_text from ${table} t) s) as ${table}`,
  ).join(", ");
  const rows = await database.sql.unsafe<FingerprintRow[]>(`select ${columns}`);
  const row = rows[0];
  if (row === undefined) throw new Error("Fingerprint query returned no row");
  return row;
}

beforeAll(async () => {
  database = await createTestDatabase();
  await seedDemoData(database.db);
});

afterAll(async () => {
  await database.drop();
});

describe("seedDemoData", () => {
  it("creates the three demo workspaces with tax profiles, clients and months of entries", async () => {
    const [counts] = await database.sql<
      {
        users: number;
        workspaces: number;
        memberships: number;
        tax_profiles: number;
        clients: number;
        projects: number;
        tasks: number;
        time_entries: number;
        budgets: number;
        invoices: number;
      }[]
    >`
      select
        (select count(*)::int from users) as users,
        (select count(*)::int from workspaces) as workspaces,
        (select count(*)::int from memberships) as memberships,
        (select count(*)::int from tax_profiles) as tax_profiles,
        (select count(*)::int from clients) as clients,
        (select count(*)::int from projects) as projects,
        (select count(*)::int from tasks) as tasks,
        (select count(*)::int from time_entries) as time_entries,
        (select count(*)::int from budgets) as budgets,
        (select count(*)::int from invoices) as invoices
    `;
    expect(counts).toBeDefined();
    expect(counts?.users).toBe(3);
    expect(counts?.workspaces).toBe(3);
    expect(counts?.memberships).toBe(3);
    expect(counts?.tax_profiles).toBe(3);
    expect(counts?.clients).toBe(9);
    expect(counts?.projects).toBe(9);
    expect(counts?.time_entries).toBeGreaterThan(450);
    expect(counts?.budgets).toBe(9);
    expect(counts?.invoices).toBe(3);

    const profiles = await database.sql<
      { slug: string; pack_id: string; country: string; name: string }[]
    >`
      select w.slug, p.pack_id, p.country, p.name
      from tax_profiles p
      join workspaces w on w.id = p.workspace_id
      where p.is_default
      order by w.slug
    `;
    expect(profiles).toEqual([
      {
        slug: "demo-alex-carter-studio",
        pack_id: "generic",
        country: "GB",
        name: "UK VAT",
      },
      {
        slug: "demo-giulia-bianchi-design",
        pack_id: "it",
        country: "IT",
        name: "Forfettario INPS",
      },
      {
        slug: "demo-marco-rossi-sviluppo",
        pack_id: "it",
        country: "IT",
        name: "Ordinario INPS",
      },
    ]);

    const currencies = await database.sql<{ currency: string }[]>`
      select distinct currency from clients order by currency
    `;
    expect(currencies.map((row) => row.currency)).toEqual(["CAD", "CHF", "EUR", "GBP", "USD"]);
  });

  it("spans six months of time entries and uses fixed-price projects and near-alert budgets", async () => {
    const [range] = await database.sql<{ months: number; min_start: string; max_start: string }[]>`
      select
        count(distinct to_char(started_at at time zone 'UTC', 'YYYY-MM'))::int as months,
        min(started_at)::text as min_start,
        max(started_at)::text as max_start
      from time_entries
    `;
    expect(range?.months).toBe(6);
    expect(range?.min_start).toContain("2026-01");
    expect(range?.max_start).toContain("2026-06");

    const [fixed] = await database.sql<{ count: number; currencies: string[] }[]>`
      select
        count(*)::int as count,
        array_agg(distinct currency order by currency) as currencies
      from projects
      where billing_mode = 'fixed'
        and fixed_amount_minor is not null
        and fixed_amount_currency = currency
        and fixed_amount_minor > 0
    `;
    expect(fixed).toEqual({ count: 3, currencies: ["EUR", "USD"] });

    const budgets = await database.sql<
      {
        kind: string;
        seconds: string | null;
        amount_minor: string | null;
        consumed_seconds: string;
      }[]
    >`
      select
        b.kind,
        b.seconds::text as seconds,
        b.amount_minor::text as amount_minor,
        coalesce(sum(te.duration_seconds), 0)::text as consumed_seconds
      from budgets b
      left join time_entries te
        on te.workspace_id = b.workspace_id
       and te.project_id = b.project_id
       and te.billable
       and te.deleted_at is null
      group by b.id
      order by b.id
    `;
    expect(budgets).toHaveLength(9);
    const hoursBudgets = budgets.filter((budget) => budget.kind === "hours");
    expect(hoursBudgets.length).toBeGreaterThanOrEqual(5);
    let crossed = 0;
    let approaching = 0;
    for (const budget of hoursBudgets) {
      const consumed = Number(budget.consumed_seconds);
      const seconds = Number(budget.seconds);
      const ratio = consumed / seconds;
      expect(ratio).toBeGreaterThan(0.7);
      expect(ratio).toBeLessThan(1.1);
      if (ratio >= 0.8) crossed += 1;
      if (ratio < 0.8) approaching += 1;
    }
    expect(crossed).toBeGreaterThan(0);
    expect(approaching).toBeGreaterThan(0);
    expect(budgets.filter((budget) => budget.kind === "amount")).toHaveLength(2);
  });

  it("is idempotent: a second run changes no table", async () => {
    const before = await fingerprints();
    const summary = await seedDemoData(database.db);
    expect(summary.workspaces).toBe(3);
    expect(await fingerprints()).toEqual(before);

    const [counts] = await database.sql<{ entries: number; invoices: number }[]>`
      select
        (select count(*)::int from time_entries) as entries,
        (select count(*)::int from invoices) as invoices
    `;
    expect(counts).toEqual({ entries: summary.timeEntries, invoices: summary.invoices });
  });
});
