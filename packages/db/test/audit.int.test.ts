import { createHash, randomUUID } from "node:crypto";
import {
  assertCurrencyCode,
  decimal,
  decimalToString,
  extend,
  money,
  price,
  sum,
  toDecimalString,
  zero,
} from "@fairhour/money";
import type { RoundingMode } from "@fairhour/money";
import {
  ENGINE_VERSION,
  computationFromJson,
  computationToJson,
  type InvoiceComputationJson,
} from "@fairhour/tax-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditRepository, writeAudit } from "../src/repositories/audit.ts";
import { forWorkspace } from "../src/repositories/base.ts";
import { BudgetsRepository } from "../src/repositories/budgets.ts";
import { ClientsRepository, type Client } from "../src/repositories/clients.ts";
import type { New, WorkspaceContext } from "../src/repositories/context.ts";
import { ExpensesRepository } from "../src/repositories/expenses.ts";
import {
  InvoicesRepository,
  type InvoiceDraftLineInput,
  type InvoiceSnapshotInput,
  type NewInvoiceDraft,
} from "../src/repositories/invoices.ts";
import { ProjectsRepository, type Project } from "../src/repositories/projects.ts";
import { RatesRepository } from "../src/repositories/rates.ts";
import { TagsRepository } from "../src/repositories/tags.ts";
import { TasksRepository } from "../src/repositories/tasks.ts";
import { TaxProfilesRepository, type TaxProfile } from "../src/repositories/tax-profiles.ts";
import { TimeEntriesRepository } from "../src/repositories/time-entries.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import {
  createClient,
  createMembership,
  createProject,
  createUser,
  createWorkspace,
} from "./repository-fixtures.ts";

let database: TestDatabase;
let firstContext: WorkspaceContext;
let secondContext: WorkspaceContext;

function auditIn(ctx: WorkspaceContext): AuditRepository {
  return forWorkspace(database.db, ctx).repository(AuditRepository);
}

function clientInput(overrides: Partial<New<Client>> = {}): New<Client> {
  return {
    name: `Client ${randomUUID()}`,
    legalName: null,
    kind: "business",
    country: "IT",
    vatId: null,
    taxCode: null,
    email: null,
    phone: null,
    addressLine1: null,
    addressLine2: null,
    postalCode: null,
    city: null,
    province: null,
    pec: null,
    sdiCode: null,
    isWithholdingAgent: false,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: null,
    hoursPerDay: null,
    halfDayMaxHours: null,
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    paymentTermsDays: 30,
    notes: null,
    ...overrides,
  };
}

function projectInput(clientId: string, overrides: Partial<New<Project>> = {}): New<Project> {
  return {
    clientId,
    name: `Project ${randomUUID()}`,
    code: null,
    description: null,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: null,
    hoursPerDay: null,
    halfDayMaxHours: null,
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    isBillable: true,
    color: null,
    startsOn: null,
    endsOn: null,
    ...overrides,
  };
}

function profileInput(overrides: Partial<New<TaxProfile>> = {}): New<TaxProfile> {
  return {
    name: `Profile ${randomUUID()}`,
    packId: "generic",
    country: "IT",
    config: { tax: { kind: "none" } },
    isDefault: false,
    ...overrides,
  };
}

function draftLine(overrides: Partial<InvoiceDraftLineInput> = {}): InvoiceDraftLineInput {
  return {
    kind: "service",
    description: "Consulting",
    quantity: decimal("10"),
    unit: "hour",
    unitPrice: price("100", "EUR"),
    treatment: { kind: "standard" },
    entryIds: [],
    ...overrides,
  };
}

function draftInput(clientId: string, overrides: Partial<NewInvoiceDraft> = {}): NewInvoiceDraft {
  return {
    clientId,
    documentKind: "invoice",
    issueDate: "2026-03-15",
    currency: "EUR",
    clientSnapshot: { name: "Private Client Snapshot", country: "IT" },
    lines: [draftLine()],
    ...overrides,
  };
}

function treatmentJson(treatment: InvoiceDraftLineInput["treatment"]): Record<string, unknown> {
  switch (treatment.kind) {
    case "rate":
      if (treatment.rate === undefined) throw new Error("A rate treatment needs its rate");
      return { kind: "rate", rate: decimalToString(treatment.rate) };
    case "exempt":
    case "out-of-scope":
      return treatment.reference === undefined
        ? { kind: treatment.kind }
        : { kind: treatment.kind, reference: treatment.reference };
    case "standard":
    case "excluded":
      return { kind: treatment.kind };
  }
}

function snapshotFor(draft: NewInvoiceDraft, mode: RoundingMode = "halfUp"): InvoiceSnapshotInput {
  const currency = assertCurrencyCode(draft.currency);
  const nets = draft.lines.map((line) => extend(line.unitPrice, line.quantity, mode));
  const subtotal = sum(nets, currency);
  const raw = {
    schemaVersion: 1,
    engine: { name: "@fairhour/tax-core", version: ENGINE_VERSION },
    pack: { id: "generic", version: "1.0.0" },
    parameters: { id: "params-generic", effectiveFrom: draft.issueDate },
    issueDate: draft.issueDate,
    documentKind: draft.documentKind,
    currency: draft.currency,
    client: { country: "IT", kind: "business", isWithholdingAgent: false },
    lines: draft.lines.map((line, index) => ({
      id: `line-${index + 1}`,
      kind: line.kind,
      description: line.description,
      quantity: decimalToString(line.quantity),
      unit: line.unit,
      unitPrice: decimalToString(line.unitPrice.amount),
      treatment: treatmentJson(line.treatment),
      net: toDecimalString(extend(line.unitPrice, line.quantity, mode)),
      groupId: "group-1",
    })),
    subtotal: toDecimalString(subtotal),
    components: [],
    vatSummary: [
      {
        groupId: "group-1",
        treatment: "taxable",
        label: { key: "test.vat" },
        base: toDecimalString(subtotal),
        tax: toDecimalString(zero(currency)),
      },
    ],
    taxableBase: toDecimalString(subtotal),
    taxTotal: toDecimalString(zero(currency)),
    total: toDecimalString(subtotal),
    withholdingTotal: toDecimalString(zero(currency)),
    netPayable: toDecimalString(subtotal),
    legalNotes: [],
    warnings: [],
    trace: [],
  };
  const computation = computationFromJson(raw);
  const canonical: InvoiceComputationJson = computationToJson(computation);
  const hash = createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");

  return {
    computation: canonical,
    formatted: { en: { title: "Invoice" }, it: { title: "Fattura" } },
    hash,
    computedAt: "2026-03-15T10:00:00Z",
    packId: "generic",
    packVersion: "1.0.0",
    parametersId: "params-generic",
    parametersEffectiveFrom: draft.issueDate,
  };
}

beforeAll(async () => {
  database = await createTestDatabase();
  const userId = await createUser(database);
  firstContext = await createMembership(
    database,
    await createWorkspace(database, "audit-first"),
    userId,
  );
  secondContext = await createMembership(
    database,
    await createWorkspace(database, "audit-second"),
    userId,
  );
});

afterAll(async () => {
  await database.drop();
});

describe("audit log repositories", () => {
  it("writes actor, action, entity and a PII-free diff for client changes", async () => {
    const clients = forWorkspace(database.db, firstContext).repository(ClientsRepository);
    const client = await clients.create(
      clientInput({
        name: "Secret Name",
        legalName: "Secret Legal",
        email: "secret@example.com",
        phone: "+39 000",
        addressLine1: "Secret Street 1",
        notes: "Secret note",
      }),
    );

    const created = await auditIn(firstContext).list({ entityType: "client", entityId: client.id });
    expect(created.items).toHaveLength(1);
    expect(created.items[0]).toMatchObject({
      actorUserId: firstContext.userId,
      actorKind: "user",
      action: "client.created",
      entityType: "client",
      entityId: client.id,
    });
    expect(created.items[0]?.diff).toMatchObject({ after: { id: client.id, currency: "EUR" } });
    const diffJson = JSON.stringify(created.items[0]?.diff);
    expect(diffJson).not.toContain("Secret Name");
    expect(diffJson).not.toContain("Secret Legal");
    expect(diffJson).not.toContain("secret@example.com");
    expect(diffJson).not.toContain("Secret Street");
    expect(diffJson).not.toContain("Secret note");

    await clients.update(client.id, { billingMode: "fixed", fixedAmount: money(1000n, "EUR") });
    await clients.archive(client.id);
    await clients.restore(client.id);
    await clients.delete(client.id);

    const all = await auditIn(firstContext).list({
      entityType: "client",
      entityId: client.id,
      limit: 10,
    });
    expect(all.items.map((entry) => entry.action)).toEqual([
      "client.deleted",
      "client.restored",
      "client.archived",
      "client.updated",
      "client.created",
    ]);
    expect(all.items[3]?.diff).toMatchObject({
      changed: ["billingMode", "fixedAmount"],
    });
  });

  it("audits projects, tasks and tags", async () => {
    const ctx = firstContext;
    const scope = forWorkspace(database.db, ctx);
    const clientId = await createClient(database, ctx.workspaceId);
    const project = await scope.repository(ProjectsRepository).create(projectInput(clientId));
    const taskRepository = scope.repository(TasksRepository);
    const task = await taskRepository.create({
      projectId: project.id,
      name: "Secret Task",
      description: "Secret description",
      estimateSeconds: 3600n,
      isBillable: true,
      position: 0,
    });
    await taskRepository.update(task.id, { position: 1 });
    await taskRepository.reorder(project.id, [task.id]);
    const tag = await scope.repository(TagsRepository).create({ name: "Secret Tag", color: null });

    const entries = await auditIn(ctx).list({ limit: 10 });
    const actions = entries.items.map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "project.created",
        "task.created",
        "task.updated",
        "task.reordered",
        "tag.created",
      ]),
    );
    const taskEntry = entries.items.find(
      (entry) => entry.action === "task.created" && entry.entityId === task.id,
    );
    expect(JSON.stringify(taskEntry?.diff)).not.toContain("Secret Task");
    expect(JSON.stringify(taskEntry?.diff)).not.toContain("Secret description");
    const tagEntry = entries.items.find(
      (entry) => entry.action === "tag.created" && entry.entityId === tag.id,
    );
    expect(JSON.stringify(tagEntry?.diff)).not.toContain("Secret Tag");
  });

  it("audits time entry lifecycle, timer stops and split/merge", async () => {
    const ctx = firstContext;
    const scope = forWorkspace(database.db, ctx);
    const entries = scope.repository(TimeEntriesRepository);
    const clientId = await createClient(database, ctx.workspaceId);
    const projectId = await createProject(database, ctx.workspaceId, clientId);
    const created = await entries.create({
      userId: ctx.userId,
      projectId,
      taskId: null,
      description: "Secret work",
      startedAt: "2026-04-01T08:00:00Z",
      endedAt: "2026-04-01T09:00:00Z",
      durationSeconds: 3600n,
      billable: true,
      source: "web",
    });
    await entries.update(created.id, { description: "Updated work" });
    const [first, second] = await entries.split(created.id, "2026-04-01T08:30:00Z");
    const merged = await entries.merge([first.id, second.id]);
    await entries.delete(merged.id);
    await entries.restore(merged.id);

    const firstEntry = await entries.start({ startedAt: "2026-04-02T08:00:00Z" });
    const secondEntry = await entries.start({ startedAt: "2026-04-02T09:00:00Z" });
    await entries.stop({ entryId: secondEntry.id, endedAt: "2026-04-02T09:30:00Z" });

    const entriesPage = await auditIn(ctx).list({ entityType: "time_entry", limit: 50 });
    const actions = entriesPage.items.map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "time_entry.created",
        "time_entry.updated",
        "time_entry.split",
        "time_entry.merged",
        "time_entry.deleted",
        "time_entry.restored",
        "time_entry.started",
        "time_entry.stopped",
      ]),
    );
    expect(entriesPage.items.some((entry) => entry.entityId === firstEntry.id)).toBe(true);
    const createdAudit = entriesPage.items.find(
      (entry) =>
        entry.action === "time_entry.created" &&
        entry.entityId === created.id &&
        entry.diff.before === undefined,
    );
    expect(JSON.stringify(createdAudit?.diff)).not.toContain("Secret work");
  });

  it("audits rates, budgets and expenses", async () => {
    const ctx = firstContext;
    const scope = forWorkspace(database.db, ctx);
    const clientId = await createClient(database, ctx.workspaceId);
    const projectId = await createProject(database, ctx.workspaceId, clientId);

    const rates = scope.repository(RatesRepository);
    const rate = await rates.set({
      scope: "project",
      projectId,
      unit: "hour",
      amount: decimal("100"),
      currency: "EUR",
    });
    await rates.set({
      scope: "project",
      projectId,
      unit: "hour",
      amount: decimal("120"),
      currency: "EUR",
    });
    await rates.archive(rate.id);
    await rates.delete(rate.id);

    const budgets = scope.repository(BudgetsRepository);
    const budget = await budgets.upsert({
      projectId,
      kind: "hours",
      seconds: 3600n,
    });
    await budgets.upsert({ projectId, kind: "hours", seconds: 7200n });
    await budgets.archive(budget.id);
    await budgets.delete(budget.id);

    const expenses = scope.repository(ExpensesRepository);
    const expense = await expenses.create({
      clientId,
      projectId,
      taskId: null,
      kind: "expense",
      spentOn: "2026-04-01",
      description: "Secret expense description",
      quantity: decimal("1"),
      unit: "item",
      unitPrice: price("10", "EUR"),
      amount: money(1000n, "EUR"),
      billable: true,
      notes: "Secret expense note",
    });
    await expenses.update(expense.id, { billable: false });
    await expenses.archive(expense.id);
    await expenses.restore(expense.id);
    await expenses.delete(expense.id);

    const entries = await auditIn(ctx).list({ limit: 100 });
    const actions = entries.items.map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "rate.created",
        "rate.updated",
        "rate.archived",
        "rate.deleted",
        "budget.created",
        "budget.updated",
        "budget.archived",
        "budget.deleted",
        "expense.created",
        "expense.updated",
        "expense.archived",
        "expense.restored",
        "expense.deleted",
      ]),
    );
    const expenseAudit = entries.items.find(
      (entry) => entry.action === "expense.created" && entry.entityId === expense.id,
    );
    expect(JSON.stringify(expenseAudit?.diff)).not.toContain("Secret expense");
  });

  it("audits tax profiles and invoice drafts, issue and void", async () => {
    const ctx = firstContext;
    const scope = forWorkspace(database.db, ctx);
    const profiles = scope.repository(TaxProfilesRepository);
    const firstProfile = await profiles.create(profileInput({ isDefault: true }));
    const secondProfile = await profiles.create(profileInput());
    await profiles.update(secondProfile.id, { isDefault: true });
    await profiles.setDefault(firstProfile.id);
    await profiles.archive(secondProfile.id);
    await profiles.delete(secondProfile.id);

    const clientId = await createClient(database, ctx.workspaceId);
    const invoices = scope.repository(InvoicesRepository);
    const draftInputValue = draftInput(clientId);
    const draft = await invoices.createDraft(draftInputValue);
    const changedDraft = draftInput(clientId, {
      notes: "Secret invoice note",
      lines: [draftLine({ description: "Secret line" })],
    });
    const updated = await invoices.updateDraft(draft.id, {
      notes: changedDraft.notes ?? null,
      lines: changedDraft.lines,
    });
    const issued = await invoices.issue(updated.id, {
      issueDate: changedDraft.issueDate,
      numberYear: 2026,
      snapshot: snapshotFor(changedDraft),
    });
    await invoices.void(issued.id, { voidedAt: "2026-03-20T10:00:00Z", reason: "Secret reason" });

    const secondDraft = await invoices.createDraft(draftInput(clientId));
    await invoices.deleteDraft(secondDraft.id);

    const entries = await auditIn(ctx).list({ limit: 100 });
    const profileActions = entries.items
      .filter((entry) => entry.entityType === "tax_profile")
      .map((entry) => entry.action);
    expect(profileActions).toEqual(
      expect.arrayContaining([
        "tax_profile.created",
        "tax_profile.updated",
        "tax_profile.archived",
        "tax_profile.deleted",
      ]),
    );
    const invoiceActions = entries.items
      .filter((entry) => entry.entityType === "invoice")
      .map((entry) => entry.action);
    expect(invoiceActions).toEqual(
      expect.arrayContaining([
        "invoice.created",
        "invoice.updated",
        "invoice.issued",
        "invoice.voided",
        "invoice.deleted",
      ]),
    );
    const issuedAudit = entries.items.find(
      (entry) => entry.action === "invoice.issued" && entry.entityId === issued.id,
    );
    expect(issuedAudit?.diff).toMatchObject({
      before: { status: "draft" },
      after: { status: "issued", number: issued.number },
    });
    const issuedJson = JSON.stringify(issuedAudit?.diff);
    expect(issuedJson).not.toContain("Secret invoice note");
    expect(issuedJson).not.toContain("Secret line");
    expect(issuedJson).not.toContain("Secret reason");
    expect(issuedJson).not.toContain("Private Client Snapshot");
    const updatedAudit = entries.items.find(
      (entry) => entry.action === "invoice.updated" && entry.entityId === draft.id,
    );
    expect(updatedAudit?.diff).toMatchObject({ changed: ["notes", "lines"] });
  });

  it("writes system entries with a null actor user and optional request id", async () => {
    await writeAudit(database.db, firstContext, {
      action: "invoice.synced",
      entityType: "invoice",
      entityId: randomUUID(),
      diff: { after: { source: "import" } },
      actorKind: "system",
      requestId: "request-123",
    });
    const page = await auditIn(firstContext).list({ entityType: "invoice", limit: 1 });
    expect(page.items[0]).toMatchObject({
      actorUserId: null,
      actorKind: "system",
      action: "invoice.synced",
      requestId: "request-123",
    });
  });

  it("rolls back the audit entry with the change when the transaction fails", async () => {
    const before = await auditIn(firstContext).list({ limit: 200 });
    const scope = forWorkspace(database.db, firstContext);
    const name = `Rolled back ${randomUUID()}`;
    await expect(
      scope.transaction(async (tx) => {
        await tx.repository(ClientsRepository).create(clientInput({ name }));
        throw new Error("force rollback");
      }),
    ).rejects.toThrow("force rollback");
    const after = await auditIn(firstContext).list({ limit: 200 });
    expect(after.items.length).toBe(before.items.length);
    const clients = await database.sql<{ count: number }[]>`
      select count(*)::int as count from clients
      where workspace_id = ${firstContext.workspaceId} and name = ${name}
    `;
    expect(clients[0]?.count).toBe(0);
  });

  it("filters by entity, actor and time range and paginates newest first", async () => {
    const ctx = firstContext;
    const clients = forWorkspace(database.db, ctx).repository(ClientsRepository);
    const first = await clients.create(clientInput());
    const second = await clients.create(clientInput());

    const byEntity = await auditIn(ctx).list({ entityType: "client", entityId: first.id });
    expect(byEntity.items.map((entry) => entry.entityId)).toEqual([first.id]);

    const byActor = await auditIn(ctx).list({
      actorUserId: ctx.userId,
      entityType: "client",
      entityId: second.id,
    });
    expect(byActor.items).toHaveLength(1);

    const future = await auditIn(ctx).list({ from: "2999-01-01T00:00:00Z" });
    expect(future.items).toHaveLength(0);
    const past = await auditIn(ctx).list({ to: "2000-01-01T00:00:00Z" });
    expect(past.items).toHaveLength(0);
    const around = await auditIn(ctx).list({
      entityType: "client",
      entityId: second.id,
      from: new Date(Date.now() - 60_000).toISOString(),
      to: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(around.items).toHaveLength(1);

    const firstPage = await auditIn(ctx).list({ entityType: "client", limit: 1 });
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.nextCursor).not.toBeNull();
    const secondPage = await auditIn(ctx).list({
      entityType: "client",
      limit: 1,
      cursor: firstPage.nextCursor ?? "",
    });
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.items[0]?.id).not.toBe(firstPage.items[0]?.id);
  });

  it("never reads another workspace's audit history", async () => {
    const foreign = await forWorkspace(database.db, secondContext)
      .repository(ClientsRepository)
      .create(clientInput());
    const page = await auditIn(firstContext).list({ limit: 200 });
    expect(page.items.some((entry) => entry.workspaceId === secondContext.workspaceId)).toBe(false);
    const byEntity = await auditIn(firstContext).list({ entityId: foreign.id });
    expect(byEntity.items).toHaveLength(0);
  });

  it("is append-only: updates and deletes are rejected by the database", async () => {
    const ctx = firstContext;
    await writeAudit(database.db, ctx, {
      action: "client.created",
      entityType: "client",
      entityId: randomUUID(),
      diff: {},
    });
    const page = await auditIn(ctx).list({ limit: 1 });
    const entry = page.items[0];
    if (entry === undefined) throw new Error("expected an audit entry");

    await expect(
      database.sql`update audit_log set action = 'changed' where id = ${entry.id.toString()}::bigint`,
    ).rejects.toThrow(/append-only/);
    await expect(
      database.sql`delete from audit_log where id = ${entry.id.toString()}::bigint`,
    ).rejects.toThrow(/append-only/);
  });
});
