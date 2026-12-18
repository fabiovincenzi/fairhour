import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GdprDataStore, GDPR_DELETED_USER_NAME, toGdprRecord } from "../src/repositories/gdpr.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import {
  createClient,
  createMembership,
  createProject,
  createTask,
  createWorkspace,
} from "./repository-fixtures.ts";

let database: TestDatabase;
let store: GdprDataStore;

beforeAll(async () => {
  database = await createTestDatabase();
  store = new GdprDataStore(database.db);
});

afterAll(async () => {
  await database.drop();
});

async function createAccount(name: string, email: string, locale = "it"): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email, locale, time_zone)
    values (${id}, ${name}, ${email}, ${locale}, 'Europe/Rome')
  `;
  return id;
}

async function addIssuedInvoice(
  workspaceId: string,
  clientId: string,
  userId: string,
  sequence: number,
): Promise<string> {
  const rows = await database.sql<{ id: string }[]>`
    insert into invoices (
      workspace_id, client_id, status, issue_date, currency,
      number, number_year, number_sequence, issued_at,
      computation_json, computation_formatted_json, computation_hash,
      pack_id, pack_version, subtotal_minor, tax_total_minor,
      withholding_total_minor, total_minor, net_payable_minor, created_by
    ) values (
      ${workspaceId}, ${clientId}, 'issued', '2026-01-15', 'EUR',
      ${`2026-${String(sequence).padStart(4, "0")}`}, 2026, ${sequence}, now(),
      '{}'::jsonb, '{}'::jsonb, ${"a".repeat(64)},
      'generic', '1.0.0', 1000, 0,
      0, 1000, 1000, ${userId}
    )
    returning id
  `;
  const row = rows[0];
  if (row === undefined) throw new Error("invoice insert returned no row");
  return row.id;
}

async function addDraftInvoice(
  workspaceId: string,
  clientId: string,
  userId: string,
): Promise<string> {
  const rows = await database.sql<{ id: string }[]>`
    insert into invoices (workspace_id, client_id, issue_date, currency, created_by)
    values (${workspaceId}, ${clientId}, '2026-02-01', 'EUR', ${userId})
    returning id
  `;
  const row = rows[0];
  if (row === undefined) throw new Error("invoice insert returned no row");
  return row.id;
}

describe("GdprDataStore.collect", () => {
  it("returns the account, its workspaces and JSON-safe records", async () => {
    const email = `ada-${randomUUID()}@example.com`;
    const userId = await createAccount("Ada Lovelace", email);
    const workspaceId = await createWorkspace(database, "gdpr-export");
    await createMembership(database, workspaceId, userId, "owner");
    const clientId = await createClient(database, workspaceId);
    const projectId = await createProject(database, workspaceId, clientId);
    await createTask(database, workspaceId, projectId);
    const invoiceId = await addDraftInvoice(workspaceId, clientId, userId);

    await database.sql`
      insert into time_entries (workspace_id, user_id, project_id, description, started_at, ended_at, duration_seconds)
      values (${workspaceId}, ${userId}, ${projectId}, 'Export me', '2026-01-02T09:00:00Z', '2026-01-02T10:00:00Z', 3600)
    `;

    const collected = await store.collect(userId);

    expect(collected?.account).toMatchObject({
      id: userId,
      name: "Ada Lovelace",
      email,
      locale: "it",
      timeZone: "Europe/Rome",
    });
    expect(collected?.workspaces).toHaveLength(1);
    const exported = collected?.workspaces[0];
    expect(exported?.workspace).toMatchObject({ id: workspaceId, role: "owner" });
    expect(exported?.records.clients?.map((row) => row.id)).toEqual([clientId]);
    expect(exported?.records.projects?.map((row) => row.id)).toEqual([projectId]);
    expect(exported?.records.invoices?.map((row) => row.id)).toEqual([invoiceId]);
    expect(exported?.records.timeEntries?.[0]).toMatchObject({
      userId,
      durationSeconds: "3600",
      startedAt: "2026-01-02T09:00:00.000Z",
    });
    expect(JSON.parse(JSON.stringify(collected))).toEqual(collected);
  });

  it("returns null for an account that does not exist", async () => {
    await expect(store.collect(randomUUID())).resolves.toBeNull();
  });
});

describe("toGdprRecord", () => {
  it("converts timestamps and bigint minor units without using a float", () => {
    expect(
      toGdprRecord({
        at: new Date("2026-03-04T05:06:07.000Z"),
        amountMinor: 9007199254740993n,
        nested: { values: [1n, null] },
      }),
    ).toEqual({
      at: "2026-03-04T05:06:07.000Z",
      amountMinor: "9007199254740993",
      nested: { values: ["1", null] },
    });
  });
});

describe("GdprDataStore.erase", () => {
  it("anonymizes the account, removes personal access data and keeps invoices", async () => {
    const email = `erase-${randomUUID()}@example.com`;
    const userId = await createAccount("Grace Hopper", email);
    const workspaceId = await createWorkspace(database, "gdpr-erase");
    await createMembership(database, workspaceId, userId, "owner");
    const clientId = await createClient(database, workspaceId);
    const issuedId = await addIssuedInvoice(workspaceId, clientId, userId, 1);
    const draftId = await addDraftInvoice(workspaceId, clientId, userId);
    const tokenHash = "b".repeat(64);

    await database.sql`insert into sessions (id, token, user_id, expires_at) values (${randomUUID()}, ${randomUUID()}, ${userId}, now() + interval '1 day')`;
    await database.sql`
      insert into accounts (id, user_id, account_id, provider_id)
      values (${randomUUID()}, ${userId}, ${randomUUID()}, 'magic-link')
    `;
    await database.sql`
      insert into passkeys (id, name, public_key, user_id, credential_id, counter, device_type, backed_up, transports, aaguid)
      values (${randomUUID()}, 'YubiKey', ${"p".repeat(64)}, ${userId}, ${"q".repeat(64)}, 0, 'single_device', false, 'usb', '')
    `;
    await database.sql`
      insert into verifications (id, identifier, value, expires_at)
      values (${randomUUID()}, ${email}, 'secret', now() + interval '10 minutes')
    `;
    await database.sql`
      insert into api_tokens (workspace_id, user_id, name, token_prefix, token_hash)
      values (${workspaceId}, ${userId}, 'Personal', 'fh_1234', ${tokenHash})
    `;
    await database.sql`
      insert into share_links (workspace_id, created_by, kind, params, token_hash, expires_at)
      values (${workspaceId}, ${userId}, 'report', '{}'::jsonb, ${"c".repeat(64)}, now() + interval '1 day')
    `;
    await database.sql`
      insert into workspace_invitations (workspace_id, email, role, token_hash, invited_by, expires_at)
      values (${workspaceId}, ${`guest-${randomUUID()}@example.com`}, 'viewer', ${"d".repeat(64)}, ${userId}, now() + interval '1 day')
    `;
    await database.sql`
      insert into workspace_invitations (workspace_id, email, role, token_hash, expires_at)
      values (${workspaceId}, ${email}, 'member', ${"e".repeat(64)}, now() + interval '1 day')
    `;
    await database.sql`
      insert into time_entries (workspace_id, user_id, description, started_at, ended_at, duration_seconds)
      values (${workspaceId}, ${userId}, 'Private meeting', '2026-01-02T09:00:00Z', '2026-01-02T10:00:00Z', 3600)
    `;
    await database.sql`
      insert into expenses (
        workspace_id, kind, spent_on, description, unit,
        unit_price_amount, unit_price_currency, amount_minor, amount_currency,
        notes, created_by, updated_by
      ) values (
        ${workspaceId}, 'expense', '2026-01-03', 'Dinner with a client', 'item',
        '20.00', 'EUR', 2000, 'EUR', 'Client phone number: 555-0100', ${userId}, ${userId}
      )
    `;
    await database.sql`update clients set created_by = ${userId}, updated_by = ${userId} where id = ${clientId}`;
    await database.sql`
      insert into audit_log (workspace_id, actor_user_id, action, entity_type, entity_id, diff)
      values (${workspaceId}, ${userId}, 'time_entry.created', 'time_entry', ${randomUUID()}, '{}'::jsonb)
    `;

    const replacementEmail = `deleted+${randomUUID()}@invalid.example`;
    const at = new Date("2026-03-04T05:06:07.000Z");
    const result = await store.erase(userId, { at, replacementEmail });

    expect(result).toEqual({
      anonymizedAt: "2026-03-04T05:06:07.000Z",
      invoicesRetained: 2,
    });

    const [user] = await database.sql<
      { name: string; email: string; image: string | null; email_verified: boolean }[]
    >`select name, email, image, email_verified from users where id = ${userId}`;
    expect(user).toEqual({
      name: GDPR_DELETED_USER_NAME,
      email: replacementEmail,
      image: null,
      email_verified: false,
    });

    const [counts] = await database.sql<
      {
        sessions: number;
        accounts: number;
        passkeys: number;
        verifications: number;
        apiTokens: number;
        shareLinks: number;
        memberships: number;
        invoices: number;
      }[]
    >`
      select
        (select count(*)::int from sessions where user_id = ${userId}) as sessions,
        (select count(*)::int from accounts where user_id = ${userId}) as accounts,
        (select count(*)::int from passkeys where user_id = ${userId}) as passkeys,
        (select count(*)::int from verifications where identifier = ${email}) as verifications,
        (select count(*)::int from api_tokens where user_id = ${userId}) as "apiTokens",
        (select count(*)::int from share_links where created_by = ${userId}) as "shareLinks",
        (select count(*)::int from memberships where user_id = ${userId}) as memberships,
        (select count(*)::int from invoices where workspace_id = ${workspaceId}) as invoices
    `;
    expect(counts).toEqual({
      sessions: 0,
      accounts: 0,
      passkeys: 0,
      verifications: 0,
      apiTokens: 0,
      shareLinks: 0,
      memberships: 0,
      invoices: 2,
    });

    const [timeEntry] = await database.sql<
      { description: string; deleted_at: string | null }[]
    >`select description, deleted_at from time_entries where user_id = ${userId}`;
    expect(timeEntry?.description).toBe("");
    expect(timeEntry?.deleted_at).not.toBeNull();

    const [expense] = await database.sql<
      {
        description: string;
        notes: string | null;
        created_by: string | null;
        updated_by: string | null;
      }[]
    >`select description, notes, created_by, updated_by from expenses where workspace_id = ${workspaceId}`;
    expect(expense).toEqual({
      description: "",
      notes: null,
      created_by: null,
      updated_by: null,
    });

    const [client] = await database.sql<
      { created_by: string | null; updated_by: string | null }[]
    >`select created_by, updated_by from clients where id = ${clientId}`;
    expect(client).toEqual({ created_by: null, updated_by: null });

    const [audit] = await database.sql<{ actor_user_id: string | null }[]>`
      select actor_user_id from audit_log where workspace_id = ${workspaceId}
    `;
    expect(audit?.actor_user_id).toBeNull();

    const invitations = await database.sql<
      { email: string; invited_by: string | null; revoked_at: string | null }[]
    >`select email, invited_by, revoked_at from workspace_invitations where workspace_id = ${workspaceId} order by email`;
    const anonymizedInvitation = invitations.find((row) => row.email === replacementEmail);
    const guestInvitation = invitations.find((row) => row.email !== replacementEmail);
    expect(anonymizedInvitation?.invited_by).toBeNull();
    expect(anonymizedInvitation?.revoked_at).toEqual(expect.any(String));
    expect(guestInvitation?.invited_by).toBeNull();
    expect(guestInvitation?.email).toContain("@example.com");

    const kept = await database.sql<{ id: string }[]>`
      select id from invoices where id in (${issuedId}, ${draftId})
    `;
    expect(kept).toHaveLength(2);

    const second = await store.erase(userId, { at, replacementEmail: "other@invalid.example" });
    expect(second).toEqual({
      anonymizedAt: "2026-03-04T05:06:07.000Z",
      invoicesRetained: 2,
    });
  });

  it("returns null for an account that does not exist", async () => {
    await expect(
      store.erase(randomUUID(), {
        at: new Date(),
        replacementEmail: "deleted+missing@invalid.example",
      }),
    ).resolves.toBeNull();
  });
});
