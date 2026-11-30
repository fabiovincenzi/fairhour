import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "./harness.ts";

interface ColumnRow {
  tableName: string;
  columnName: string;
  dataType: string;
  characterLength: number | null;
  numericPrecision: number | null;
  numericScale: number | null;
}

interface IndexRow {
  indexdef: string;
}

interface IdRow {
  id: string;
}

let database: TestDatabase;
let workspaceSequence = 0;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

async function createWorkspace(): Promise<string> {
  workspaceSequence += 1;
  const slug = `workspace-${workspaceSequence}`;
  const [row] = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (row === undefined) throw new Error("workspace insert returned no row");
  return row.id;
}

async function createUser(): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email) values (${id}, 'Test User', ${`${id}@example.com`})
  `;
  return id;
}

async function createClient(workspaceId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${workspaceId}, ${`Client ${randomUUID()}`}, 'IT', 'EUR')
    returning id
  `;
  if (row === undefined) throw new Error("client insert returned no row");
  return row.id;
}

describe("core domain schema", () => {
  it("stores money as bigint minor units and decimals as exact numeric strings", async () => {
    const columns = await database.sql<ColumnRow[]>`
      select
        table_name as "tableName",
        column_name as "columnName",
        data_type as "dataType",
        character_maximum_length as "characterLength",
        numeric_precision as "numericPrecision",
        numeric_scale as "numericScale"
      from information_schema.columns
      where table_schema = 'public'
    `;

    const find = (tableName: string, columnName: string): ColumnRow => {
      const column = columns.find(
        (candidate) => candidate.tableName === tableName && candidate.columnName === columnName,
      );
      if (column === undefined) throw new Error(`missing column ${tableName}.${columnName}`);
      return column;
    };

    expect(find("clients", "fixed_amount_minor").dataType).toBe("bigint");
    expect(find("clients", "fixed_amount_currency").dataType).toBe("character");
    expect(find("clients", "fixed_amount_currency").characterLength).toBe(3);
    expect(find("clients", "hours_per_day").dataType).toBe("numeric");
    expect(find("clients", "hours_per_day").numericScale).toBe(4);
    expect(find("rates", "amount").numericPrecision).toBe(20);
    expect(find("rates", "amount").numericScale).toBe(8);
    expect(find("expenses", "unit_price_amount").numericPrecision).toBe(20);
    expect(find("time_entries", "duration_seconds").dataType).toBe("bigint");
    expect(find("invoices", "total_minor").dataType).toBe("bigint");
    expect(find("invoices", "computation_hash").characterLength).toBe(64);

    expect(
      columns.filter(
        (column) => column.dataType === "real" || column.dataType === "double precision",
      ),
    ).toEqual([]);
  });

  it("uses timestamptz for every timestamp", async () => {
    const columns = await database.sql<ColumnRow[]>`
      select
        table_name as "tableName",
        column_name as "columnName",
        data_type as "dataType",
        character_maximum_length as "characterLength",
        numeric_precision as "numericPrecision",
        numeric_scale as "numericScale"
      from information_schema.columns
      where table_schema = 'public'
    `;

    const timestamps = columns.filter((column) => column.dataType.startsWith("timestamp"));
    expect(timestamps.length).toBeGreaterThan(0);
    expect(timestamps.every((column) => column.dataType === "timestamp with time zone")).toBe(true);
    expect(columns.filter((column) => column.dataType === "timestamp without time zone")).toEqual(
      [],
    );
  });

  it("gives every tenant table with an id a unique (workspace_id, id) key", async () => {
    const rows = await database.sql<{ tableName: string }[]>`
      select class.relname as "tableName"
      from pg_constraint con
      join pg_class class on class.oid = con.conrelid
      join pg_namespace namespace on namespace.oid = class.relnamespace
      where con.contype = 'u'
        and namespace.nspname = 'public'
        and (
          select array_agg(attribute.attname::text order by key.ord)
          from unnest(con.conkey) with ordinality as key(attnum, ord)
          join pg_attribute attribute
            on attribute.attrelid = con.conrelid and attribute.attnum = key.attnum
        ) = array['workspace_id', 'id']
    `;

    const tables = new Set(rows.map((row) => row.tableName));
    for (const table of [
      "memberships",
      "workspace_invitations",
      "clients",
      "projects",
      "tasks",
      "tags",
      "time_entries",
      "rates",
      "budgets",
      "expenses",
      "tax_profiles",
      "invoices",
      "invoice_lines",
      "share_links",
      "api_tokens",
      "webhooks",
      "webhook_deliveries",
    ]) {
      expect(tables.has(table), table).toBe(true);
    }
  });

  it("rejects a child row that references a parent in another workspace", async () => {
    const firstWorkspace = await createWorkspace();
    const secondWorkspace = await createWorkspace();
    const client = await createClient(firstWorkspace);

    await expect(
      database.sql`
        insert into projects (workspace_id, client_id, name, currency)
        values (${secondWorkspace}, ${client}, 'Cross tenant project', 'EUR')
      `,
    ).rejects.toThrow(/projects_workspace_client_fk|foreign key/i);
  });

  it("allows one running timer per user across all workspaces", async () => {
    const firstWorkspace = await createWorkspace();
    const secondWorkspace = await createWorkspace();
    const user = await createUser();

    const [firstEntry] = await database.sql<IdRow[]>`
      insert into time_entries (workspace_id, user_id, started_at)
      values (${firstWorkspace}, ${user}, now())
      returning id
    `;
    if (firstEntry === undefined) throw new Error("time entry insert returned no row");

    await expect(
      database.sql`
        insert into time_entries (workspace_id, user_id, started_at)
        values (${secondWorkspace}, ${user}, now())
      `,
    ).rejects.toThrow(/time_entries_one_running_per_user|duplicate key/i);

    await database.sql`
      update time_entries
      set ended_at = started_at + interval '1 hour', duration_seconds = 3600
      where id = ${firstEntry.id}
    `;

    await expect(
      database.sql`
        insert into time_entries (workspace_id, user_id, started_at)
        values (${secondWorkspace}, ${user}, now())
      `,
    ).resolves.toBeDefined();
  });

  it("defines the partial unique running-timer index", async () => {
    const rows = await database.sql<IndexRow[]>`
      select indexdef from pg_indexes
      where schemaname = 'public' and indexname = 'time_entries_one_running_per_user'
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexdef).toMatch(/UNIQUE/);
    expect(rows[0]?.indexdef).toMatch(/ended_at IS NULL/);
    expect(rows[0]?.indexdef).toMatch(/deleted_at IS NULL/);
  });

  it("makes audit_log append-only", async () => {
    const workspace = await createWorkspace();
    const [entry] = await database.sql<IdRow[]>`
      insert into audit_log (workspace_id, action, entity_type, entity_id, diff)
      values (${workspace}, 'client.created', 'client', gen_random_uuid(), '{}'::jsonb)
      returning id
    `;
    if (entry === undefined) throw new Error("audit insert returned no row");

    await expect(
      database.sql`update audit_log set action = 'client.updated' where id = ${entry.id}`,
    ).rejects.toThrow(/audit_log is append-only/);
    await expect(database.sql`delete from audit_log where id = ${entry.id}`).rejects.toThrow(
      /audit_log is append-only/,
    );
  });

  it("makes issued invoices, their lines and provenance immutable", async () => {
    const workspace = await createWorkspace();
    const user = await createUser();
    const client = await createClient(workspace);

    const [invoice] = await database.sql<IdRow[]>`
      insert into invoices (workspace_id, client_id, issue_date, currency)
      values (${workspace}, ${client}, '2026-11-30', 'EUR')
      returning id
    `;
    if (invoice === undefined) throw new Error("invoice insert returned no row");

    const [line] = await database.sql<IdRow[]>`
      insert into invoice_lines (
        workspace_id, invoice_id, position, kind, description, quantity, unit,
        unit_price_amount, unit_price_currency, amount_minor, amount_currency
      ) values (
        ${workspace}, ${invoice.id}, 0, 'service', 'Consulting', '1.00000000', 'hour',
        '100.00000000', 'EUR', 10000, 'EUR'
      )
      returning id
    `;
    if (line === undefined) throw new Error("invoice line insert returned no row");

    await database.sql`
      update invoices set
        status = 'issued',
        number = '2026-0001',
        number_year = 2026,
        number_sequence = 1,
        issued_at = now(),
        issued_by = ${user},
        computation_json = '{}'::jsonb,
        computation_formatted_json = '{}'::jsonb,
        computation_hash = ${"a".repeat(64)},
        pack_id = 'generic',
        pack_version = '1.0.0',
        subtotal_minor = 10000,
        tax_total_minor = 0,
        withholding_total_minor = 0,
        total_minor = 10000,
        net_payable_minor = 10000
      where id = ${invoice.id}
    `;

    await expect(
      database.sql`update invoices set notes = 'changed' where id = ${invoice.id}`,
    ).rejects.toThrow(/immutable once issued/);
    await expect(
      database.sql`update invoice_lines set description = 'changed' where id = ${line.id}`,
    ).rejects.toThrow(/not a draft/);
    await expect(database.sql`delete from invoices where id = ${invoice.id}`).rejects.toThrow(
      /immutable once issued/,
    );

    await expect(
      database.sql`
        update invoices set
          status = 'void',
          voided_at = now(),
          void_reason = 'test void',
          voided_by = ${user}
        where id = ${invoice.id}
      `,
    ).resolves.toBeDefined();

    await expect(
      database.sql`update invoices set void_reason = 'changed' where id = ${invoice.id}`,
    ).rejects.toThrow(/immutable once issued/);
  });
});
