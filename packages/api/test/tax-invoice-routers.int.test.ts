import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { z } from "zod";
import type { Context, WorkspaceRole } from "../src/context.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";
import type { invoicePreviewInput, invoiceSaveInput } from "../src/routers/invoices.ts";

const logger = createLogger({ level: "silent" });

let database: TestDatabase;

interface IdRow {
  id: string;
}

interface Account {
  readonly userId: string;
  readonly workspaceId: string;
  readonly context: Context;
}

interface Tenant {
  readonly workspaceId: string;
  readonly owner: Account;
  readonly member: Account;
  readonly viewer: Account;
  readonly profileId: string;
  readonly clientId: string;
  readonly projectId: string;
  readonly entryId: string;
}

const GENERIC_CONFIG = { tax: { kind: "rate", rate: "20" } };
const IT_CONFIG = { regime: "forfettario", socialSecurity: { kind: "none" } };

type PreviewInput = z.input<typeof invoicePreviewInput>;
type SaveInput = z.input<typeof invoiceSaveInput>;

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email)
    values (${id}, ${`${label} User`}, ${`${id}@example.com`})
  `;
  return id;
}

async function createWorkspace(label: string): Promise<string> {
  const slug = `${label}-${randomUUID().slice(0, 8)}`.toLowerCase();
  const [row] = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (row === undefined) throw new Error("workspace insert returned no row");
  return row.id;
}

async function createAccount(
  workspaceId: string,
  role: WorkspaceRole,
  label: string,
): Promise<Account> {
  const userId = await createUser(label);
  const [membership] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role})
    returning id
  `;
  if (membership === undefined) throw new Error("membership insert returned no row");
  return {
    userId,
    workspaceId,
    context: {
      session: {
        id: `session-${membership.id}`,
        userId,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      },
      workspace: { id: workspaceId, membershipId: membership.id, role },
      logger,
      db: database.db,
    },
  };
}

async function createTaxProfile(
  workspaceId: string,
  packId = "generic",
  config: unknown = GENERIC_CONFIG,
  isDefault = true,
): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into tax_profiles (workspace_id, name, pack_id, country, config, is_default)
    values (
      ${workspaceId}, ${`Profile ${randomUUID()}`}, ${packId}, 'IT',
      ${JSON.stringify(config)}::jsonb, ${isDefault}
    )
    returning id
  `;
  if (row === undefined) throw new Error("tax profile insert returned no row");
  return row.id;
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

async function createProject(workspaceId: string, clientId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into projects (workspace_id, client_id, name, currency)
    values (${workspaceId}, ${clientId}, ${`Project ${randomUUID()}`}, 'EUR')
    returning id
  `;
  if (row === undefined) throw new Error("project insert returned no row");
  return row.id;
}

async function createTimeEntry(
  workspaceId: string,
  userId: string,
  projectId: string,
  hours: number,
): Promise<string> {
  const start = "2026-03-02T08:00:00Z";
  const end = new Date(Date.parse(start) + hours * 3_600_000).toISOString();
  const [row] = await database.sql<IdRow[]>`
    insert into time_entries (
      workspace_id, user_id, project_id, description, started_at, ended_at, billable
    )
    values (${workspaceId}, ${userId}, ${projectId}, 'Consulting', ${start}::timestamptz,
      ${end}::timestamptz, true)
    returning id
  `;
  if (row === undefined) throw new Error("time entry insert returned no row");
  return row.id;
}

function callerFor(account: Account) {
  return createCaller(account.context);
}

async function createTenant(
  label: string,
  options: { readonly packId?: string; readonly config?: unknown; readonly hours?: number } = {},
): Promise<Tenant> {
  const workspaceId = await createWorkspace(label);
  const owner = await createAccount(workspaceId, "owner", `${label}-owner`);
  const member = await createAccount(workspaceId, "member", `${label}-member`);
  const viewer = await createAccount(workspaceId, "viewer", `${label}-viewer`);
  const profileId = await createTaxProfile(
    workspaceId,
    options.packId ?? "generic",
    options.config ?? GENERIC_CONFIG,
  );
  const clientId = await createClient(workspaceId);
  const projectId = await createProject(workspaceId, clientId);
  const entryId = await createTimeEntry(workspaceId, owner.userId, projectId, options.hours ?? 10);
  await callerFor(owner).rates.set({
    scope: "workspace",
    unit: "hour",
    amount: "100",
    currency: "EUR",
  });
  return { workspaceId, owner, member, viewer, profileId, clientId, projectId, entryId };
}

function previewInput(tenant: Tenant, overrides: Partial<PreviewInput> = {}): PreviewInput {
  return {
    clientId: tenant.clientId,
    issueDate: "2026-04-02",
    period: { from: "2026-03-01", to: "2026-03-31" },
    timeZone: "Europe/Rome",
    grouping: "project",
    hoursScale: 2,
    ...overrides,
  };
}

function saveInput(tenant: Tenant, overrides: Partial<SaveInput> = {}): SaveInput {
  return {
    ...previewInput(tenant),
    notes: "Thank you",
    paymentTermsDays: 15,
    ...overrides,
  };
}

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

describe("taxProfiles router", () => {
  it("reads the default profile or one by id and isolates workspaces", async () => {
    const first = await createTenant("tax-get-a");
    const second = await createTenant("tax-get-b");
    const caller = callerFor(first.owner);

    const defaultProfile = await caller.taxProfiles.get();
    expect(defaultProfile).toMatchObject({
      id: first.profileId,
      workspaceId: first.workspaceId,
      packId: "generic",
      country: "IT",
      isDefault: true,
    });
    await expect(caller.taxProfiles.get({ id: first.profileId })).resolves.toEqual(defaultProfile);
    await expect(callerFor(first.viewer).taxProfiles.get()).resolves.toEqual(defaultProfile);

    await expect(
      callerFor(second.owner).taxProfiles.get({ id: first.profileId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.taxProfiles.get({ id: randomUUID() })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await callerFor(second.owner).taxProfiles.get()).id).toBe(second.profileId);
  });

  it("updates the profile with a config validated by the pack schema", async () => {
    const tenant = await createTenant("tax-update");
    const caller = callerFor(tenant.owner);

    await expect(
      callerFor(tenant.viewer).taxProfiles.update({
        id: tenant.profileId,
        config: { tax: { kind: "rate", rate: "22" } },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      callerFor(tenant.member).taxProfiles.update({ id: tenant.profileId, name: "Denied" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const updated = await caller.taxProfiles.update({
      id: tenant.profileId,
      config: { tax: { kind: "rate", rate: "22" } },
      name: "VAT 22",
    });
    expect(updated.name).toBe("VAT 22");
    expect(updated.config).toMatchObject({
      tax: { kind: "rate", rate: "22" },
      taxLabel: "VAT",
    });

    await expect(
      caller.taxProfiles.update({
        id: tenant.profileId,
        config: { tax: { kind: "rate", rate: "not a rate" } },
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const italian = await caller.taxProfiles.update({
      id: tenant.profileId,
      packId: "it",
      config: IT_CONFIG,
    });
    expect(italian).toMatchObject({ packId: "it", config: { regime: "forfettario" } });

    await expect(
      caller.taxProfiles.update({ id: tenant.profileId, packId: "xx" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses to update another workspace's profile", async () => {
    const first = await createTenant("tax-isolation-a");
    const second = await createTenant("tax-isolation-b");

    await expect(
      callerFor(second.owner).taxProfiles.update({
        id: first.profileId,
        config: { tax: { kind: "none" } },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      callerFor(first.owner).taxProfiles.get({ id: first.profileId }),
    ).resolves.toMatchObject({ config: { tax: { kind: "rate", rate: "20" } } });
  });
});

describe("invoices router", () => {
  it("previews the draft built from billable time and computes it with the workspace pack", async () => {
    const tenant = await createTenant("invoice-preview");
    const caller = callerFor(tenant.owner);

    const preview = await caller.invoices.preview(previewInput(tenant));

    expect(preview).toMatchObject({
      clientId: tenant.clientId,
      taxProfileId: tenant.profileId,
      packId: "generic",
      issueDate: "2026-04-02",
      currency: "EUR",
    });
    expect(preview.draft.input).toMatchObject({
      issueDate: "2026-04-02",
      documentKind: "invoice",
      currency: "EUR",
      client: { country: "IT", kind: "business", isWithholdingAgent: false },
    });
    const lines = preview.draft.input.lines as readonly Record<string, unknown>[];
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      id: `p:${tenant.projectId}`,
      kind: "service",
      quantity: "10.00",
      unit: "hour",
      unitPrice: "100.00000000",
      treatment: { kind: "standard" },
    });
    expect(typeof lines[0]?.description).toBe("string");
    expect(preview.draft.provenance).toEqual([
      {
        lineId: `p:${tenant.projectId}`,
        entryIds: [tenant.entryId],
      },
    ]);
    expect(preview.draft.adjustments).toEqual([]);
    expect(preview.computation).toMatchObject({
      pack: { id: "generic" },
      parameters: { id: "generic-v1" },
      issueDate: "2026-04-02",
      documentKind: "invoice",
      currency: "EUR",
      subtotal: "1000.00",
      taxTotal: "200.00",
      total: "1200.00",
      netPayable: "1200.00",
    });
    const formattedEn = preview.formatted.en as {
      readonly trace: readonly {
        readonly step: number;
        readonly ruleId: string;
        readonly text: string;
      }[];
    };
    expect(preview.formatted.en).toMatchObject({
      locale: "en",
      totals: { subtotal: "€1,000.00", total: "€1,200.00" },
    });
    expect(formattedEn.trace[0]).toMatchObject({ step: 1, ruleId: "core" });
    expect(formattedEn.trace.some((step) => step.text.includes("Subtotal"))).toBe(true);
    expect(preview.formatted.it).toMatchObject({ locale: "it" });

    await expect(callerFor(tenant.viewer).invoices.preview(previewInput(tenant))).resolves.toEqual(
      preview,
    );
  });

  it("uses the tax profile chosen in the input and validates the preview input", async () => {
    const tenant = await createTenant("invoice-preview-it", {
      packId: "it",
      config: IT_CONFIG,
    });
    const caller = callerFor(tenant.owner);

    const preview = await caller.invoices.preview(
      previewInput(tenant, { taxProfileId: tenant.profileId }),
    );
    expect(preview).toMatchObject({
      taxProfileId: tenant.profileId,
      packId: "it",
      computation: { pack: { id: "it" }, subtotal: "1000.00" },
    });

    await expect(
      caller.invoices.preview(
        previewInput(tenant, { period: { from: "2026-03-31", to: "2026-03-01" } }),
      ),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.invoices.preview(previewInput(tenant, { taxProfileId: randomUUID() })),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("saves an immutable snapshot with gapless numbers and keeps reading it after config changes", async () => {
    const tenant = await createTenant("invoice-save");
    const caller = callerFor(tenant.owner);
    const request = saveInput(tenant);

    const preview = await caller.invoices.preview(previewInput(tenant));
    const issued = await caller.invoices.save(request);

    expect(issued).toMatchObject({
      clientId: tenant.clientId,
      taxProfileId: tenant.profileId,
      status: "issued",
      documentKind: "invoice",
      issueDate: "2026-04-02",
      periodFrom: "2026-03-01",
      periodTo: "2026-03-31",
      number: "INV-2026-0001",
      numberYear: 2026,
      numberSequence: 1,
      notes: "Thank you",
      paymentTermsDays: 15,
      dueDate: "2026-04-17",
      currency: "EUR",
      subtotal: { amount: "1000.00", currency: "EUR" },
      taxTotal: { amount: "200.00", currency: "EUR" },
      total: { amount: "1200.00", currency: "EUR" },
      netPayable: { amount: "1200.00", currency: "EUR" },
      packId: "generic",
      parametersId: "generic-v1",
    });
    expect(issued.computation).toEqual(preview.computation);
    expect(issued.formatted).toEqual(preview.formatted);
    expect(issued.clientSnapshot).toMatchObject({ id: tenant.clientId, country: "IT" });

    await expect(caller.invoices.get({ id: issued.id })).resolves.toEqual(issued);

    const second = await caller.invoices.save(request);
    expect(second.number).toBe("INV-2026-0002");
    expect(second.numberSequence).toBe(2);

    await caller.taxProfiles.update({
      id: tenant.profileId,
      config: { tax: { kind: "rate", rate: "10" } },
    });
    const recomputed = await caller.invoices.preview(previewInput(tenant));
    expect(recomputed.computation).toMatchObject({ total: "1100.00" });

    const readBack = await caller.invoices.get({ id: issued.id });
    expect(readBack).toEqual(issued);
    expect(readBack.computation).toEqual(issued.computation);
    expect(readBack.formatted).toEqual(issued.formatted);
  });

  it("saves expenses as extra lines and keeps their provenance", async () => {
    const tenant = await createTenant("invoice-expenses");
    const caller = callerFor(tenant.owner);
    const expense = await caller.expenses.create({
      clientId: tenant.clientId,
      projectId: tenant.projectId,
      taskId: null,
      kind: "expense",
      spentOn: "2026-03-10",
      description: "Train ticket",
      quantity: "1",
      unit: "item",
      unitPrice: { amount: "50.00", currency: "EUR" },
      amount: { amount: "50.00", currency: "EUR" },
      billable: true,
      notes: null,
    });

    const preview = await caller.invoices.preview(
      previewInput(tenant, { expenseIds: [expense.id] }),
    );
    const lines = preview.draft.input.lines as readonly Record<string, unknown>[];
    expect(lines.map((line) => line.id)).toEqual([`p:${tenant.projectId}`, `x:${expense.id}`]);
    expect(preview.computation).toMatchObject({
      subtotal: "1050.00",
      taxTotal: "210.00",
      total: "1260.00",
    });

    const issued = await caller.invoices.save(saveInput(tenant, { expenseIds: [expense.id] }));
    expect(issued.total).toEqual({ amount: "1260.00", currency: "EUR" });
    await expect(caller.invoices.get({ id: issued.id })).resolves.toEqual(issued);
  });

  it("enforces roles and tenant isolation", async () => {
    const first = await createTenant("invoice-isolation-a");
    const second = await createTenant("invoice-isolation-b");
    const caller = callerFor(first.owner);
    const issued = await caller.invoices.save(saveInput(first));
    const foreignClientId = second.clientId;

    await expect(callerFor(first.viewer).invoices.save(saveInput(first))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(callerFor(first.member).invoices.save(saveInput(first))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const foreign = callerFor(second.owner);
    await expect(foreign.invoices.get({ id: issued.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(foreign.invoices.get({ id: randomUUID() })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      foreign.invoices.preview(
        previewInput(second, { clientId: foreignClientId, taxProfileId: first.profileId }),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(foreign.invoices.preview(previewInput(first))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(foreign.invoices.save(saveInput(first))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.invoices.preview(previewInput(first, { expenseIds: [randomUUID()] })),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
