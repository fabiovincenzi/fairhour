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
import { forWorkspace } from "../src/repositories/base.ts";
import type { New, WorkspaceContext } from "../src/repositories/context.ts";
import {
  ConstraintViolationError,
  NotFoundError,
  ReferencedRowError,
} from "../src/repositories/errors.ts";
import {
  InvoicesRepository,
  type Invoice,
  type InvoiceDraftLineInput,
  type InvoiceSnapshotInput,
  type IssueInvoiceInput,
  type NewInvoiceDraft,
} from "../src/repositories/invoices.ts";
import { TaxProfilesRepository, type TaxProfile } from "../src/repositories/tax-profiles.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

let database: TestDatabase;
let firstContext: WorkspaceContext;
let secondContext: WorkspaceContext;

function taxProfilesIn(ctx: WorkspaceContext): TaxProfilesRepository {
  return forWorkspace(database.db, ctx).repository(TaxProfilesRepository);
}

function invoicesIn(ctx: WorkspaceContext): InvoicesRepository {
  return forWorkspace(database.db, ctx).repository(InvoicesRepository);
}

async function createWorkspaceContext(label: string, userId: string): Promise<WorkspaceContext> {
  const slug = `${label}-${randomUUID().slice(0, 8)}`;
  const [workspace] = await database.sql<{ id: string }[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (workspace === undefined) throw new Error("workspace insert returned no row");

  const [membership] = await database.sql<{ id: string }[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspace.id}, ${userId}, 'owner')
    returning id
  `;
  if (membership === undefined) throw new Error("membership insert returned no row");

  return {
    workspaceId: workspace.id,
    userId,
    membershipId: membership.id,
    role: "owner",
  };
}

async function createClient(ctx: WorkspaceContext): Promise<string> {
  const [client] = await database.sql<{ id: string }[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${ctx.workspaceId}, ${`Client ${randomUUID()}`}, 'IT', 'EUR')
    returning id
  `;
  if (client === undefined) throw new Error("client insert returned no row");
  return client.id;
}

async function createTimeEntry(ctx: WorkspaceContext): Promise<string> {
  const [entry] = await database.sql<{ id: string }[]>`
    insert into time_entries (
      workspace_id, user_id, description, started_at, ended_at, duration_seconds, billable
    )
    values (
      ${ctx.workspaceId}, ${ctx.userId}, 'Work',
      '2026-03-01T08:00:00Z', '2026-03-01T09:00:00Z', 3600, true
    )
    returning id
  `;
  if (entry === undefined) throw new Error("time entry insert returned no row");
  return entry.id;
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
    clientSnapshot: { name: "Acme", country: "IT" },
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

function snapshotFor(
  draft: NewInvoiceDraft,
  packId = "generic",
  mode: RoundingMode = "halfUp",
): InvoiceSnapshotInput {
  const currency = assertCurrencyCode(draft.currency);
  const nets = draft.lines.map((line) => extend(line.unitPrice, line.quantity, mode));
  const subtotal = sum(nets, currency);
  const raw = {
    schemaVersion: 1,
    engine: { name: "@fairhour/tax-core", version: ENGINE_VERSION },
    pack: { id: packId, version: "1.0.0" },
    parameters: { id: `params-${packId}`, effectiveFrom: draft.issueDate },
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
  const canonical = computationToJson(computation);
  const hash = createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");

  return {
    computation: canonical,
    formatted: { en: { title: "Invoice" }, it: { title: "Fattura" } },
    hash,
    computedAt: "2026-03-15T10:00:00Z",
    packId,
    packVersion: "1.0.0",
    parametersId: `params-${packId}`,
    parametersEffectiveFrom: draft.issueDate,
  };
}

function issueInput(
  draft: NewInvoiceDraft,
  snapshot: InvoiceSnapshotInput = snapshotFor(draft),
): IssueInvoiceInput {
  return {
    issueDate: draft.issueDate,
    numberYear: Number(draft.issueDate.slice(0, 4)),
    snapshot,
  };
}

interface LineRow {
  id: string;
  description: string;
  quantity: string;
  unit_price_amount: string;
  amount_minor: string;
}

async function lineRows(invoiceId: string): Promise<LineRow[]> {
  return database.sql<LineRow[]>`
    select id, description, quantity::text as quantity,
      unit_price_amount::text as unit_price_amount, amount_minor::text as amount_minor
    from invoice_lines
    where invoice_id = ${invoiceId}
    order by position
  `;
}

beforeAll(async () => {
  database = await createTestDatabase();

  const userId = randomUUID();
  await database.sql`
    insert into users (id, name, email)
    values (${userId}, 'Billing User', ${`${userId}@example.com`})
  `;

  firstContext = await createWorkspaceContext("billing-a", userId);
  secondContext = await createWorkspaceContext("billing-b", userId);
});

afterAll(async () => {
  await database.drop();
});

describe("TaxProfilesRepository", () => {
  describeTenantIsolation<TaxProfile>({
    name: "tax profiles",
    setup: async () => {
      const secondRepository = taxProfilesIn(secondContext);
      const foreign = await secondRepository.create(profileInput());
      const firstRepository = taxProfilesIn(firstContext);

      return {
        foreignId: foreign.id,
        get: (id: string) => firstRepository.get(id),
        update: (id: string) => firstRepository.update(id, { name: "stolen profile" }),
        remove: (id: string) => firstRepository.delete(id),
        readForeign: () => secondRepository.get(foreign.id),
      };
    },
  });

  it("creates, reads, updates and lists profiles", async () => {
    const repository = taxProfilesIn(firstContext);
    const created = await repository.create(profileInput({ name: "Forfettario" }));

    expect(created).toMatchObject({
      name: "Forfettario",
      packId: "generic",
      country: "IT",
      isDefault: false,
      createdBy: firstContext.userId,
    });
    expect(await repository.get(created.id)).toEqual(created);

    const updated = await repository.update(created.id, {
      name: "Forfettario 2026",
      config: { tax: { kind: "none" }, note: "updated" },
    });
    expect(updated.name).toBe("Forfettario 2026");
    expect(updated.config).toMatchObject({ note: "updated" });
    expect(updated.updatedBy).toBe(firstContext.userId);

    const listed = await repository.list();
    expect(listed.items.some((profile) => profile.id === created.id)).toBe(true);

    await repository.archive(created.id);
    expect(await repository.get(created.id)).not.toBeNull();
    expect((await repository.list()).items.some((profile) => profile.id === created.id)).toBe(
      false,
    );
    expect(
      (await repository.list({ includeArchived: true })).items.some(
        (profile) => profile.id === created.id,
      ),
    ).toBe(true);
  });

  it("keeps exactly one default and lets setDefault move it", async () => {
    const context = await createWorkspaceContext("defaults", firstContext.userId);
    const repository = taxProfilesIn(context);
    const first = await repository.create(profileInput({ isDefault: true }));
    expect(await repository.getDefault()).toMatchObject({ id: first.id });

    const second = await repository.create(profileInput({ isDefault: true }));
    expect(await repository.getDefault()).toMatchObject({ id: second.id });
    expect((await repository.get(first.id))?.isDefault).toBe(false);

    await repository.setDefault(first.id);
    expect(await repository.getDefault()).toMatchObject({ id: first.id });
    expect((await repository.get(second.id))?.isDefault).toBe(false);

    await repository.archive(first.id);
    expect(await repository.getDefault()).toBeNull();
  });

  it("validates pack ids and refuses to delete a profile used by an invoice", async () => {
    const repository = taxProfilesIn(firstContext);
    await expect(repository.create(profileInput({ packId: "Not Valid" }))).rejects.toThrow(
      /pack id/i,
    );
    await expect(
      repository.create(profileInput({ config: { invalid: BigInt(1) } })),
    ).rejects.toThrow(/JSON object/i);

    const clientId = await createClient(firstContext);
    const profile = await repository.create(profileInput());
    const draft = await invoicesIn(firstContext).createDraft(
      draftInput(clientId, { taxProfileId: profile.id }),
    );
    expect(draft.taxProfileId).toBe(profile.id);

    await expect(repository.delete(profile.id)).rejects.toBeInstanceOf(ReferencedRowError);

    await invoicesIn(firstContext).deleteDraft(draft.id);
    await repository.delete(profile.id);
    expect(await repository.get(profile.id)).toBeNull();
  });

  it("rejects setting an archived profile as default", async () => {
    const repository = taxProfilesIn(firstContext);
    const profile = await repository.create(profileInput());
    await repository.archive(profile.id);
    await expect(repository.setDefault(profile.id)).rejects.toBeInstanceOf(
      ConstraintViolationError,
    );
    await expect(repository.update(profile.id, { isDefault: true })).rejects.toBeInstanceOf(
      ConstraintViolationError,
    );
  });

  it("paginates with a name cursor", async () => {
    const context = await createWorkspaceContext("profile-cursor", firstContext.userId);
    const repository = taxProfilesIn(context);
    await repository.create(profileInput({ name: "Alpha" }));
    await repository.create(profileInput({ name: "Beta" }));
    await repository.create(profileInput({ name: "Gamma" }));

    const page = await repository.list({ limit: 2 });
    expect(page.items.map((profile) => profile.name)).toEqual(["Alpha", "Beta"]);
    expect(page.nextCursor).not.toBeNull();

    const next = await repository.list({
      limit: 2,
      ...(page.nextCursor === null ? {} : { cursor: page.nextCursor }),
    });
    expect(next.items.map((profile) => profile.name)).toEqual(["Gamma"]);
    expect(next.nextCursor).toBeNull();
  });
});

describe("InvoicesRepository", () => {
  describeTenantIsolation<Invoice>({
    name: "invoices",
    setup: async () => {
      const secondClientId = await createClient(secondContext);
      const secondRepository = invoicesIn(secondContext);
      const foreign = await secondRepository.createDraft(draftInput(secondClientId));
      const firstRepository = invoicesIn(firstContext);

      return {
        foreignId: foreign.id,
        get: (id: string) => firstRepository.get(id),
        update: (id: string) => firstRepository.updateDraft(id, { notes: "stolen invoice" }),
        remove: (id: string) => firstRepository.deleteDraft(id),
        readForeign: () => secondRepository.get(foreign.id),
      };
    },
  });

  it("creates a draft with its lines and provenance", async () => {
    const clientId = await createClient(firstContext);
    const entryId = await createTimeEntry(firstContext);
    const line = draftLine({
      quantity: decimal("1.5"),
      unitPrice: price("100", "EUR"),
      entryIds: [entryId],
      treatment: { kind: "exempt", reference: "art. 10" },
    });
    const created = await invoicesIn(firstContext).createDraft(
      draftInput(clientId, {
        notes: "First draft",
        paymentTermsDays: 30,
        periodFrom: "2026-03-01",
        periodTo: "2026-03-31",
        lines: [line],
      }),
    );

    expect(created).toMatchObject({
      clientId,
      status: "draft",
      documentKind: "invoice",
      number: null,
      numberYear: null,
      numberSequence: null,
      notes: "First draft",
      dueDate: "2026-04-14",
      subtotal: null,
      computationJson: null,
    });
    expect(await invoicesIn(firstContext).get(created.id)).toEqual(created);

    const rows = await lineRows(created.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      description: "Consulting",
      quantity: "1.50000000",
      unit_price_amount: "100.00000000",
      amount_minor: "15000",
    });

    const [linked] = await database.sql<{ count: number }[]>`
      select count(*)::int as count
      from invoice_line_entries entry
      join invoice_lines line on line.id = entry.invoice_line_id
      where line.invoice_id = ${created.id}
    `;
    expect(linked?.count).toBe(1);
  });

  it("validates draft lines, periods and currencies", async () => {
    const clientId = await createClient(firstContext);
    const repository = invoicesIn(firstContext);

    await expect(
      repository.createDraft(draftInput(clientId, { periodFrom: "2026-03-01", periodTo: null })),
    ).rejects.toThrow(/period dates/i);
    await expect(
      repository.createDraft(
        draftInput(clientId, { periodFrom: "2026-03-31", periodTo: "2026-03-01" }),
      ),
    ).rejects.toThrow(/period end/i);
    await expect(
      repository.createDraft(
        draftInput(clientId, { lines: [draftLine({ unitPrice: price("100", "USD") })] }),
      ),
    ).rejects.toThrow(/invoice currency/i);
    await expect(
      repository.createDraft(
        draftInput(clientId, { lines: [draftLine({ quantity: decimal("-1") })] }),
      ),
    ).rejects.toThrow(/Quantity cannot be negative/);
    await expect(
      repository.createDraft(
        draftInput(clientId, {
          lines: [
            draftLine({
              taskId: randomUUID(),
              entryIds: [randomUUID(), randomUUID()],
            }),
          ],
        }),
      ),
    ).rejects.toBeDefined();
  });

  it("rejects a task line without its project", async () => {
    const clientId = await createClient(firstContext);
    const taskId = randomUUID();
    await expect(
      invoicesIn(firstContext).createDraft(
        draftInput(clientId, { lines: [draftLine({ taskId })] }),
      ),
    ).rejects.toThrow(/task line requires its project/i);
  });

  it("rejects duplicate time entries on one line", async () => {
    const clientId = await createClient(firstContext);
    const entryId = randomUUID();
    await expect(
      invoicesIn(firstContext).createDraft(
        draftInput(clientId, { lines: [draftLine({ entryIds: [entryId, entryId] })] }),
      ),
    ).rejects.toThrow(/only once/i);
  });

  it("lists drafts with filters and cursor pagination", async () => {
    const clientId = await createClient(firstContext);
    const repository = invoicesIn(firstContext);
    const first = await repository.createDraft(
      draftInput(clientId, { issueDate: "2026-01-01", notes: "January" }),
    );
    const second = await repository.createDraft(
      draftInput(clientId, { issueDate: "2026-02-01", notes: "February" }),
    );
    const third = await repository.createDraft(
      draftInput(clientId, {
        issueDate: "2026-03-01",
        documentKind: "credit-note",
        notes: "March",
      }),
    );

    const filtered = await repository.list({
      clientId,
      status: "draft",
      documentKind: "invoice",
      from: "2026-01-15",
      to: "2026-02-15",
    });
    expect(filtered.items.map((invoice) => invoice.id)).toEqual([second.id]);

    const page = await repository.list({ clientId, limit: 2 });
    expect(page.items.map((invoice) => invoice.id)).toEqual([third.id, second.id]);
    expect(page.nextCursor).not.toBeNull();

    const next = await repository.list({
      clientId,
      limit: 2,
      ...(page.nextCursor === null ? {} : { cursor: page.nextCursor }),
    });
    expect(next.items.map((invoice) => invoice.id)).toEqual([first.id]);
    expect(next.nextCursor).toBeNull();

    await expect(repository.list({ from: "2026-03-01", to: "2026-01-01" })).rejects.toThrow(
      /from must not be after to/,
    );
    await expect(repository.list({ cursor: "not-a-cursor" })).rejects.toBeDefined();
  });

  it("updates a draft header and replaces its lines", async () => {
    const clientId = await createClient(firstContext);
    const repository = invoicesIn(firstContext);
    const created = await repository.createDraft(draftInput(clientId));

    const updated = await repository.updateDraft(created.id, {
      notes: "Edited",
      paymentTermsDays: 10,
      periodFrom: "2026-03-01",
      periodTo: "2026-03-31",
      lines: [draftLine({ description: "Edited line", quantity: decimal("2") })],
    });

    expect(updated).toMatchObject({
      notes: "Edited",
      paymentTermsDays: 10,
      dueDate: "2026-03-25",
      periodFrom: "2026-03-01",
      periodTo: "2026-03-31",
    });
    const rows = await lineRows(created.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ description: "Edited line", amount_minor: "20000" });

    await expect(
      repository.updateDraft(created.id, { periodFrom: "2026-03-01", periodTo: null }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
    await expect(
      repository.updateDraft(created.id, {
        lines: [draftLine({ unitPrice: price("100", "USD") })],
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
    await expect(
      repository.updateDraft(created.id, { issueDate: "2026-04-01" }),
    ).resolves.toMatchObject({ dueDate: "2026-04-11" });
  });

  it("deletes a draft with its lines and provenance", async () => {
    const clientId = await createClient(firstContext);
    const entryId = await createTimeEntry(firstContext);
    const repository = invoicesIn(firstContext);
    const created = await repository.createDraft(
      draftInput(clientId, { lines: [draftLine({ entryIds: [entryId] })] }),
    );

    await repository.deleteDraft(created.id);

    expect(await repository.get(created.id)).toBeNull();
    expect(await lineRows(created.id)).toHaveLength(0);
    const [linked] = await database.sql<{ count: number }[]>`
      select count(*)::int as count
      from invoice_line_entries entry
      join invoice_lines line on line.id = entry.invoice_line_id
      where line.invoice_id = ${created.id}
    `;
    expect(linked?.count).toBe(0);
    await expect(repository.deleteDraft(created.id)).rejects.toThrow(/not found/i);
  });

  it("issues a draft with a gapless number and an immutable snapshot", async () => {
    const clientId = await createClient(firstContext);
    const profile = await taxProfilesIn(firstContext).create(profileInput());
    const repo = invoicesIn(firstContext);
    const draft = draftInput(clientId, { taxProfileId: profile.id });
    const created = await repo.createDraft(draft);
    const snapshot = snapshotFor(draft);
    const computation = computationFromJson(snapshot.computation);

    const issued = await repo.issue(created.id, issueInput(draft, snapshot));

    expect(issued).toMatchObject({
      status: "issued",
      number: "INV-2026-0001",
      numberYear: 2026,
      numberSequence: 1,
      packId: "generic",
      packVersion: "1.0.0",
      parametersId: "params-generic",
      issuedBy: firstContext.userId,
    });
    expect(issued.subtotal).toEqual(money(100000n, "EUR"));
    expect(issued.total).toEqual(money(100000n, "EUR"));
    expect(issued.netPayable).toEqual(money(100000n, "EUR"));
    expect(issued.computationJson).toEqual(snapshot.computation);
    expect(await repo.getComputation(created.id)).toEqual(computation);
    expect((await lineRows(created.id))[0]?.amount_minor).toBe("100000");

    await expect(repo.updateDraft(created.id, { notes: "late edit" })).rejects.toBeInstanceOf(
      ConstraintViolationError,
    );
    await expect(repo.deleteDraft(created.id)).rejects.toBeInstanceOf(ConstraintViolationError);
    await expect(
      database.sql`update invoices set notes = 'tampered' where id = ${created.id}`,
    ).rejects.toThrow(/immutable/i);
    await expect(database.sql`delete from invoices where id = ${created.id}`).rejects.toThrow(
      /immutable/i,
    );
    await expect(
      database.sql`update invoice_lines set description = 'tampered' where invoice_id = ${created.id}`,
    ).rejects.toThrow(/not a draft/i);
    await expect(
      database.sql`delete from invoice_lines where invoice_id = ${created.id}`,
    ).rejects.toThrow(/not a draft/i);

    await taxProfilesIn(firstContext).update(profile.id, {
      config: { tax: { kind: "none" }, changed: true },
    });
    expect(await repo.getComputation(created.id)).toEqual(computation);
  });

  it("refuses to issue a stale snapshot or one from another year/document", async () => {
    const clientId = await createClient(firstContext);
    const repo = invoicesIn(firstContext);
    const draft = draftInput(clientId);
    const created = await repo.createDraft(draft);
    const snapshot = snapshotFor(draft);

    await expect(
      repo.issue(created.id, {
        issueDate: "2026-03-15",
        numberYear: 2025,
        snapshot,
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);

    const stale = snapshotFor(draft);
    const staleLines = (stale.computation.lines as readonly Record<string, unknown>[]).map(
      (line, index) => (index === 0 ? { ...line, quantity: "9" } : line),
    );
    await expect(
      repo.issue(created.id, {
        issueDate: draft.issueDate,
        numberYear: 2026,
        snapshot: {
          ...stale,
          computation: { ...stale.computation, lines: staleLines } as InvoiceComputationJson,
        },
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);

    const creditSnapshot = snapshotFor({ ...draft, documentKind: "credit-note" });
    await expect(
      repo.issue(created.id, {
        issueDate: draft.issueDate,
        numberYear: 2026,
        snapshot: creditSnapshot,
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);

    await expect(
      repo.issue(created.id, {
        issueDate: draft.issueDate,
        numberYear: 2026,
        snapshot: { ...snapshot, hash: "0".repeat(64) },
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);

    await expect(
      repo.issue(created.id, {
        issueDate: draft.issueDate,
        numberYear: 2026,
        snapshot: { ...snapshot, packVersion: "9.9.9" },
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
  });

  it("voids an issued invoice without changing its number or snapshot", async () => {
    const clientId = await createClient(firstContext);
    const repo = invoicesIn(firstContext);
    const draft = draftInput(clientId);
    const created = await repo.createDraft(draft);
    const snapshot = snapshotFor(draft);
    const issued = await repo.issue(created.id, issueInput(draft, snapshot));

    const voided = await repo.void(created.id, {
      voidedAt: "2026-03-16T09:00:00Z",
      reason: "Wrong customer",
    });

    expect(voided).toMatchObject({
      status: "void",
      number: issued.number,
      numberSequence: issued.numberSequence,
      voidReason: "Wrong customer",
      voidedBy: firstContext.userId,
    });
    expect(voided.computationJson).toEqual(issued.computationJson);
    expect(await repo.getComputation(created.id)).toEqual(
      computationFromJson(snapshot.computation),
    );
    await expect(
      repo.void(created.id, { voidedAt: "2026-03-17T09:00:00Z", reason: "Again" }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
    await expect(
      repo.void(created.id, { voidedAt: "2026-03-17T09:00:00Z", reason: "  " }),
    ).rejects.toThrow(/void reason/i);
    await expect(repo.updateDraft(created.id, { notes: "late" })).rejects.toBeInstanceOf(
      ConstraintViolationError,
    );
    await expect(repo.deleteDraft(created.id)).rejects.toBeInstanceOf(ConstraintViolationError);
  });

  it("allocates consecutive numbers for concurrent issues without gaps", async () => {
    const context = await createWorkspaceContext("numbering", firstContext.userId);
    const clientId = await createClient(context);
    const repo = invoicesIn(context);
    const draft = draftInput(clientId);
    const snapshot = snapshotFor(draft);
    const drafts = await Promise.all(Array.from({ length: 6 }, () => repo.createDraft(draft)));

    const issued = await Promise.all(
      drafts.map((invoice) => repo.issue(invoice.id, issueInput(draft, snapshot))),
    );

    const sequences = issued.map((invoice) => invoice.numberSequence ?? 0).sort((a, b) => a - b);
    expect(sequences).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(issued.map((invoice) => invoice.number)).size).toBe(6);

    const failed = await repo.createDraft(draftInput(clientId));
    const badSnapshot = snapshotFor(draftInput(clientId));
    await expect(
      repo.issue(failed.id, {
        issueDate: draftInput(clientId).issueDate,
        numberYear: 2026,
        snapshot: {
          ...badSnapshot,
          computation: {
            ...badSnapshot.computation,
            lines: [],
            subtotal: "0.00",
            vatSummary: [],
            taxableBase: "0.00",
            total: "0.00",
            netPayable: "0.00",
          },
        },
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);

    const nextDraft = draftInput(clientId);
    const next = await repo.createDraft(nextDraft);
    const issuedNext = await repo.issue(next.id, issueInput(nextDraft));
    expect(issuedNext.numberSequence).toBe(7);
  });

  it("rolls back the allocated number when an issue transaction fails", async () => {
    const context = await createWorkspaceContext("rollback-number", firstContext.userId);
    const clientId = await createClient(context);
    const scope = forWorkspace(database.db, context);
    const draft = draftInput(clientId);
    const snapshot = snapshotFor(draft);
    const created = await scope.repository(InvoicesRepository).createDraft(draft);

    await expect(
      scope.transaction(async (transaction) => {
        await transaction
          .repository(InvoicesRepository)
          .issue(created.id, issueInput(draft, snapshot));
        throw new Error("force rollback");
      }),
    ).rejects.toThrow("force rollback");

    expect(await scope.repository(InvoicesRepository).get(created.id)).toMatchObject({
      status: "draft",
    });

    const nextDraft = draftInput(clientId);
    const next = await scope.repository(InvoicesRepository).createDraft(nextDraft);
    const issued = await scope
      .repository(InvoicesRepository)
      .issue(next.id, issueInput(nextDraft, snapshotFor(nextDraft)));
    expect(issued.numberSequence).toBe(1);
  });

  it("uses an independent number series for credit notes", async () => {
    const context = await createWorkspaceContext("credit-notes", firstContext.userId);
    const clientId = await createClient(context);
    const repo = invoicesIn(context);
    const draft = draftInput(clientId, { documentKind: "credit-note" });
    const created = await repo.createDraft(draft);

    const issued = await repo.issue(created.id, issueInput(draft));
    expect(issued).toMatchObject({
      documentKind: "credit-note",
      number: "CN-2026-0001",
      numberSequence: 1,
    });
  });

  it("issues invoices and credit notes in the same workspace without collisions", async () => {
    const context = await createWorkspaceContext("mixed-kinds", firstContext.userId);
    const clientId = await createClient(context);
    const repo = invoicesIn(context);
    const invoiceDraft = draftInput(clientId);
    const creditDraft = draftInput(clientId, { documentKind: "credit-note" });
    const invoiceCreated = await repo.createDraft(invoiceDraft);
    const creditCreated = await repo.createDraft(creditDraft);

    const invoice = await repo.issue(invoiceCreated.id, issueInput(invoiceDraft));
    const credit = await repo.issue(creditCreated.id, issueInput(creditDraft));

    expect(invoice).toMatchObject({
      documentKind: "invoice",
      number: "INV-2026-0001",
      numberYear: 2026,
      numberSequence: 1,
    });
    expect(credit).toMatchObject({
      documentKind: "credit-note",
      number: "CN-2026-0001",
      numberYear: 2026,
      numberSequence: 1,
    });
    expect(invoice.number).not.toBe(credit.number);
  });

  it("accepts a snapshot computed with a non-halfUp line rounding mode", async () => {
    const context = await createWorkspaceContext("half-even", firstContext.userId);
    const clientId = await createClient(context);
    const repo = invoicesIn(context);
    const draft = draftInput(clientId, {
      lines: [draftLine({ quantity: decimal("10"), unitPrice: price("0.4125", "EUR") })],
    });
    const created = await repo.createDraft(draft);
    const snapshot = snapshotFor(draft, "generic", "halfEven");

    const issued = await repo.issue(created.id, issueInput(draft, snapshot));

    expect(issued.subtotal).toEqual(money(412n, "EUR"));
    expect(issued.total).toEqual(money(412n, "EUR"));
    expect((await lineRows(created.id))[0]?.amount_minor).toBe("412");
  });

  it("does not expose a computation for a draft", async () => {
    const clientId = await createClient(firstContext);
    const repo = invoicesIn(firstContext);
    const created = await repo.createDraft(draftInput(clientId));

    await expect(repo.getComputation(created.id)).rejects.toBeInstanceOf(ConstraintViolationError);
    await expect(repo.getComputation(randomUUID())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a snapshot with an invalid computation document", async () => {
    const clientId = await createClient(firstContext);
    const repo = invoicesIn(firstContext);
    const draft = draftInput(clientId);
    const created = await repo.createDraft(draft);
    const snapshot = snapshotFor(draft);

    await expect(
      repo.issue(created.id, {
        issueDate: draft.issueDate,
        numberYear: 2026,
        snapshot: { ...snapshot, computation: { not: "a computation" } },
      }),
    ).rejects.toThrow(/computation/i);
  });

  it("rejects a snapshot whose line totals do not match the draft", async () => {
    const clientId = await createClient(firstContext);
    const repo = invoicesIn(firstContext);
    const draft = draftInput(clientId);
    const created = await repo.createDraft(draft);
    const snapshot = snapshotFor(draft);
    const changed = computationFromJson({
      ...snapshot.computation,
      lines: [
        {
          ...(snapshot.computation.lines as readonly Record<string, unknown>[])[0],
          net: "90.00",
        },
      ],
      subtotal: "90.00",
      vatSummary: [
        {
          ...(snapshot.computation.vatSummary as readonly Record<string, unknown>[])[0],
          base: "90.00",
        },
      ],
      taxableBase: "90.00",
      total: "90.00",
      netPayable: "90.00",
    });
    const computation = computationToJson(changed);
    const hash = createHash("sha256").update(JSON.stringify(computation), "utf8").digest("hex");
    await expect(
      repo.issue(created.id, {
        issueDate: draft.issueDate,
        numberYear: 2026,
        snapshot: { ...snapshot, computation, hash },
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
  });

  it("rejects a draft referencing another workspace's client", async () => {
    const foreignClientId = await createClient(secondContext);
    await expect(
      invoicesIn(firstContext).createDraft(draftInput(foreignClientId)),
    ).rejects.toBeInstanceOf(ReferencedRowError);
  });
});
