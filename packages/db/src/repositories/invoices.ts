import { createHash, randomUUID } from "node:crypto";
import {
  ROUNDING_MODES,
  assertCurrencyCode,
  decimal,
  decimalEquals,
  decimalToString,
  equals,
  extend,
  isCurrencyCode,
  isDecimal,
  isPrice,
  money,
  signDecimal,
  sum,
} from "@fairhour/money";
import type { Decimal, Money, Price } from "@fairhour/money";
import {
  InvoiceComputationJsonSchema,
  addDays,
  computationFromJson,
  computationToJson,
  isIsoDate,
  isJsonValue,
  isoDate,
} from "@fairhour/tax-core";
import type { InvoiceComputation, InvoiceComputationJson } from "@fairhour/tax-core";
import { and, asc, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  invoiceLineEntries,
  invoiceLines,
  invoiceNumberCounters,
  invoices,
} from "../schema/invoices.ts";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type {
  AuditFields,
  Id,
  IsoInstant,
  JsonObject,
  ListOptions,
  LocalDate,
  Page,
  UserId,
  WorkspaceContext,
} from "./context.ts";
import { ConstraintViolationError, toRepositoryError } from "./errors.ts";

/** Where an invoice is in its lifecycle; the database `CHECK` enforces the same set. */
export const invoiceStatusSchema = z.enum(["draft", "issued", "void"]);
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>;

/** Invoices and credit notes have independent counters and number series. */
export const documentKindSchema = z.enum(["invoice", "credit-note"]);
export type DocumentKind = z.infer<typeof documentKindSchema>;

export const invoiceLineKindSchema = z.enum([
  "service",
  "expense",
  "reimbursement",
  "mileage",
  "goods",
]);
export type InvoiceLineKind = z.infer<typeof invoiceLineKindSchema>;

export const invoiceLineUnitSchema = z.enum(["hour", "day", "km", "item", "lump-sum"]);
export type InvoiceLineUnit = z.infer<typeof invoiceLineUnitSchema>;

export const invoiceTreatmentKindSchema = z.enum([
  "standard",
  "rate",
  "exempt",
  "out-of-scope",
  "excluded",
]);
export type InvoiceTreatmentKind = z.infer<typeof invoiceTreatmentKindSchema>;

/** An issued invoice, its immutable snapshot and the copied totals used for listing. */
export interface Invoice extends AuditFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly clientId: Id;
  readonly taxProfileId: Id | null;
  readonly status: InvoiceStatus;
  readonly documentKind: DocumentKind;
  readonly issueDate: LocalDate;
  readonly periodFrom: LocalDate | null;
  readonly periodTo: LocalDate | null;
  readonly currency: string;
  readonly number: string | null;
  readonly numberYear: number | null;
  readonly numberSequence: number | null;
  readonly issuedAt: IsoInstant | null;
  readonly voidedAt: IsoInstant | null;
  readonly voidReason: string | null;
  readonly clientSnapshot: JsonObject;
  readonly notes: string | null;
  readonly paymentTermsDays: number | null;
  readonly dueDate: LocalDate | null;
  readonly subtotal: Money | null;
  readonly taxTotal: Money | null;
  readonly withholdingTotal: Money | null;
  readonly total: Money | null;
  readonly netPayable: Money | null;
  readonly computationJson: InvoiceComputationJson | null;
  readonly computationFormattedJson: Readonly<Record<string, unknown>> | null;
  readonly computationHash: string | null;
  readonly packId: string | null;
  readonly packVersion: string | null;
  readonly parametersId: string | null;
  readonly parametersEffectiveFrom: LocalDate | null;
  readonly computedAt: IsoInstant | null;
  readonly issuedBy: UserId | null;
  readonly voidedBy: UserId | null;
}

export interface InvoiceListOptions extends ListOptions {
  readonly clientId?: Id;
  readonly status?: InvoiceStatus;
  readonly documentKind?: DocumentKind;
  readonly from?: LocalDate;
  readonly to?: LocalDate;
}

export interface InvoiceDraftLineInput {
  readonly kind: InvoiceLineKind;
  readonly description: string;
  readonly quantity: Decimal;
  readonly unit: InvoiceLineUnit;
  readonly unitPrice: Price;
  readonly treatment: {
    readonly kind: InvoiceTreatmentKind;
    readonly rate?: Decimal;
    readonly reference?: string;
  };
  readonly projectId?: Id | null;
  readonly taskId?: Id | null;
  readonly expenseId?: Id | null;
  readonly entryIds: readonly Id[];
}

export interface NewInvoiceDraft {
  readonly clientId: Id;
  readonly taxProfileId?: Id | null;
  readonly documentKind: DocumentKind;
  readonly issueDate: LocalDate;
  readonly periodFrom?: LocalDate | null;
  readonly periodTo?: LocalDate | null;
  readonly currency: string;
  readonly notes?: string | null;
  readonly paymentTermsDays?: number | null;
  readonly clientSnapshot: JsonObject;
  readonly lines: readonly InvoiceDraftLineInput[];
}

export type InvoiceDraftPatch = Partial<Omit<NewInvoiceDraft, "documentKind" | "currency">>;

export interface InvoiceSnapshotInput {
  readonly computation: InvoiceComputationJson;
  readonly formatted: Readonly<Record<string, unknown>>;
  readonly hash: string;
  readonly computedAt: IsoInstant;
  readonly packId: string;
  readonly packVersion: string;
  readonly parametersId: string;
  readonly parametersEffectiveFrom: LocalDate;
}

export interface IssueInvoiceInput {
  readonly issueDate: LocalDate;
  readonly numberYear: number;
  readonly snapshot: InvoiceSnapshotInput;
}

export interface VoidInvoiceInput {
  readonly voidedAt: IsoInstant;
  readonly reason: string;
}

const instantSchema = z.iso.datetime({ offset: true });
const dateSchema = z.string().refine(isIsoDate, "Expected a valid date YYYY-MM-DD");
const currencySchema = z
  .string()
  .refine(isCurrencyCode, { error: "Expected a supported ISO 4217 currency code" });
const decimalSchema = z.custom<Decimal>(isDecimal);
const priceSchema = z.custom<Price>(isPrice);
const jsonObjectSchema = z.custom<JsonObject>(
  (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value) && isJsonValue(value),
  { error: "Expected a JSON object" },
);
const nullableText = z.string().nullable();
const packIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,31}$/, 'Expected a pack id such as "it" or "generic"');

const treatmentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("standard") }),
  z.object({
    kind: z.literal("rate"),
    rate: decimalSchema,
    reference: z.string().max(500).optional(),
  }),
  z.object({ kind: z.literal("exempt"), reference: z.string().max(500).optional() }),
  z.object({ kind: z.literal("out-of-scope"), reference: z.string().max(500).optional() }),
  z.object({ kind: z.literal("excluded") }),
]);

const draftLineSchema = z
  .object({
    kind: invoiceLineKindSchema,
    description: z.string().min(1).max(1000),
    quantity: decimalSchema,
    unit: invoiceLineUnitSchema,
    unitPrice: priceSchema,
    treatment: treatmentSchema,
    projectId: z.uuid().nullable().optional(),
    taskId: z.uuid().nullable().optional(),
    expenseId: z.uuid().nullable().optional(),
    entryIds: z.array(z.uuid()).max(10_000),
  })
  .superRefine((line, ctx) => {
    if (signDecimal(line.quantity) < 0) {
      ctx.addIssue({
        code: "custom",
        message: "Quantity cannot be negative",
        path: ["quantity"],
      });
    }
    if (signDecimal(line.unitPrice.amount) < 0) {
      ctx.addIssue({
        code: "custom",
        message: "Unit price cannot be negative",
        path: ["unitPrice", "amount"],
      });
    }
    if (line.taskId !== undefined && line.taskId !== null && !line.projectId) {
      ctx.addIssue({
        code: "custom",
        message: "A task line requires its project",
        path: ["projectId"],
      });
    }
    const seenEntries = new Set<string>();
    line.entryIds.forEach((entryId, index) => {
      if (seenEntries.has(entryId)) {
        ctx.addIssue({
          code: "custom",
          message: "A time entry can appear only once on a line",
          path: ["entryIds", index],
        });
      }
      seenEntries.add(entryId);
    });
  });

const draftHeaderSchema = z.object({
  clientId: z.uuid(),
  taxProfileId: z.uuid().nullable().optional(),
  documentKind: documentKindSchema,
  issueDate: dateSchema,
  periodFrom: dateSchema.nullable().optional(),
  periodTo: dateSchema.nullable().optional(),
  currency: currencySchema,
  notes: nullableText.optional(),
  paymentTermsDays: z.number().int().min(0).nullable().optional(),
  clientSnapshot: jsonObjectSchema,
});

/** Validation for a new draft: header, period and line currencies are checked together. */
export const newInvoiceDraftSchema = draftHeaderSchema
  .extend({ lines: z.array(draftLineSchema).max(500) })
  .superRefine((draft, ctx) => {
    const from = draft.periodFrom ?? null;
    const to = draft.periodTo ?? null;
    if ((from === null) !== (to === null)) {
      ctx.addIssue({
        code: "custom",
        message: "Both period dates must be set or both left empty",
        path: ["periodFrom"],
      });
    }
    if (from !== null && to !== null && to < from) {
      ctx.addIssue({
        code: "custom",
        message: "The period end must not precede its start",
        path: ["periodTo"],
      });
    }
    draft.lines.forEach((line, index) => {
      if (line.unitPrice.currency !== draft.currency) {
        ctx.addIssue({
          code: "custom",
          message: "Line unit prices must be in the invoice currency",
          path: ["lines", index, "unitPrice"],
        });
      }
    });
  });

/** Validation for a draft edit; every field is optional but unknown keys are stripped. */
export const invoiceDraftPatchSchema = z.object({
  clientId: z.uuid().optional(),
  taxProfileId: z.uuid().nullable().optional(),
  issueDate: dateSchema.optional(),
  periodFrom: dateSchema.nullable().optional(),
  periodTo: dateSchema.nullable().optional(),
  notes: nullableText.optional(),
  paymentTermsDays: z.number().int().min(0).nullable().optional(),
  clientSnapshot: jsonObjectSchema.optional(),
  lines: z.array(draftLineSchema).max(500).optional(),
});

const computationJsonSchema = z.custom<InvoiceComputationJson>(
  (value) => InvoiceComputationJsonSchema.safeParse(value).success,
  { error: "Expected a valid invoice computation JSON document" },
);

export const invoiceSnapshotSchema = z.object({
  computation: computationJsonSchema,
  formatted: jsonObjectSchema,
  hash: z.string().regex(/^[0-9a-f]{64}$/, "Expected a lowercase SHA-256 hex digest"),
  computedAt: instantSchema,
  packId: packIdSchema,
  packVersion: z.string().min(1),
  parametersId: z.string().min(1),
  parametersEffectiveFrom: dateSchema,
});

export const issueInvoiceSchema = z.object({
  issueDate: dateSchema,
  numberYear: z.number().int().min(1900).max(9999),
  snapshot: invoiceSnapshotSchema,
});

export const voidInvoiceSchema = z.object({
  voidedAt: instantSchema,
  reason: z
    .string()
    .max(1000)
    .refine((value) => value.trim() !== "", "A void reason is required"),
});

const invoiceListOptionsSchema = z
  .object({
    limit: z.number().int().optional(),
    cursor: z.string().optional(),
    includeArchived: z.boolean().optional(),
    clientId: z.uuid().optional(),
    status: invoiceStatusSchema.optional(),
    documentKind: documentKindSchema.optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.from !== undefined && input.to !== undefined && input.from > input.to) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
    }
  });

type InvoiceRow = typeof invoices.$inferSelect;
type InvoiceLineRow = typeof invoiceLines.$inferSelect;
type DraftLineInput = z.infer<typeof draftLineSchema>;
type DraftPatchInput = z.infer<typeof invoiceDraftPatchSchema>;
type InsertedInvoiceLine = typeof invoiceLines.$inferInsert & { readonly id: Id };

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const LINE_ROUNDING = "halfUp" as const;

const cursorSchema = z.object({ issueDate: dateSchema, id: z.uuid() });

async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    // Drizzle wraps driver failures in a query error; the Postgres error is its cause.
    let current: unknown = error;
    for (let depth = 0; depth < 5; depth += 1) {
      const mapped = toRepositoryError(current);
      if (mapped !== null) throw mapped;
      if (!(current instanceof Error)) break;
      current = current.cause;
    }
    throw error;
  }
}

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: { readonly issueDate: string; readonly id: string }): string {
  return Buffer.from(JSON.stringify({ issueDate: row.issueDate, id: row.id }), "utf8").toString(
    "base64url",
  );
}

function decodeCursor(cursor: string): { readonly issueDate: string; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

function optionalMoney(amount: bigint | null, currency: string): Money | null {
  return amount === null ? null : money(amount, assertCurrencyCode(currency));
}

function toInvoice(row: InvoiceRow): Invoice {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    clientId: row.clientId,
    taxProfileId: row.taxProfileId,
    status: invoiceStatusSchema.parse(row.status),
    documentKind: documentKindSchema.parse(row.documentKind),
    issueDate: row.issueDate,
    periodFrom: row.periodFrom,
    periodTo: row.periodTo,
    currency: row.currency,
    number: row.number,
    numberYear: row.numberYear,
    numberSequence: row.numberSequence,
    issuedAt: row.issuedAt === null ? null : row.issuedAt.toISOString(),
    voidedAt: row.voidedAt === null ? null : row.voidedAt.toISOString(),
    voidReason: row.voidReason,
    clientSnapshot: jsonObjectSchema.parse(row.clientSnapshot),
    notes: row.notes,
    paymentTermsDays: row.paymentTermsDays,
    dueDate: row.dueDate,
    subtotal: optionalMoney(row.subtotalMinor, row.currency),
    taxTotal: optionalMoney(row.taxTotalMinor, row.currency),
    withholdingTotal: optionalMoney(row.withholdingTotalMinor, row.currency),
    total: optionalMoney(row.totalMinor, row.currency),
    netPayable: optionalMoney(row.netPayableMinor, row.currency),
    computationJson:
      row.computationJson === null ? null : (row.computationJson as InvoiceComputationJson),
    computationFormattedJson:
      row.computationFormattedJson === null
        ? null
        : jsonObjectSchema.parse(row.computationFormattedJson),
    computationHash: row.computationHash,
    packId: row.packId,
    packVersion: row.packVersion,
    parametersId: row.parametersId,
    parametersEffectiveFrom: row.parametersEffectiveFrom,
    computedAt: row.computedAt === null ? null : row.computedAt.toISOString(),
    issuedBy: row.issuedBy,
    voidedBy: row.voidedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
  };
}

function moneySnapshot(value: Money | null): JsonObject | null {
  return value === null ? null : { amount: value.amount.toString(), currency: value.currency };
}

function auditSnapshot(invoice: Invoice): JsonObject {
  return {
    id: invoice.id,
    clientId: invoice.clientId,
    taxProfileId: invoice.taxProfileId,
    status: invoice.status,
    documentKind: invoice.documentKind,
    issueDate: invoice.issueDate,
    periodFrom: invoice.periodFrom,
    periodTo: invoice.periodTo,
    currency: invoice.currency,
    number: invoice.number,
    numberYear: invoice.numberYear,
    numberSequence: invoice.numberSequence,
    issuedAt: invoice.issuedAt,
    voidedAt: invoice.voidedAt,
    subtotal: moneySnapshot(invoice.subtotal),
    taxTotal: moneySnapshot(invoice.taxTotal),
    withholdingTotal: moneySnapshot(invoice.withholdingTotal),
    total: moneySnapshot(invoice.total),
    netPayable: moneySnapshot(invoice.netPayable),
    computationHash: invoice.computationHash,
    packId: invoice.packId,
    packVersion: invoice.packVersion,
    parametersId: invoice.parametersId,
    parametersEffectiveFrom: invoice.parametersEffectiveFrom,
    computedAt: invoice.computedAt,
  };
}

function definedPatchKeys(value: object): string[] {
  const record = value as Record<string, unknown>;
  return Object.keys(record).filter((key) => record[key] !== undefined);
}

function snapshotChanges(before: JsonObject, after: JsonObject): string[] {
  return Object.keys(after).filter(
    (key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null),
  );
}

function dueDateFor(issueDate: LocalDate, paymentTermsDays: number | null): LocalDate | null {
  if (paymentTermsDays === null) return null;
  return addDays(isoDate(issueDate), paymentTermsDays);
}

function assertDraft(row: InvoiceRow): void {
  if (row.status !== "draft") {
    throw new ConstraintViolationError({
      table: "invoices",
      constraint: "invoices_are_immutable_when_issued",
    });
  }
}

function documentNumberPrefix(kind: DocumentKind): string {
  switch (kind) {
    case "invoice":
      return "INV";
    case "credit-note":
      return "CN";
  }
}

function treatmentReference(treatment: DraftLineInput["treatment"]): string | null {
  switch (treatment.kind) {
    case "rate":
    case "exempt":
    case "out-of-scope":
      return treatment.reference ?? null;
    case "standard":
    case "excluded":
      return null;
  }
}

function lineInsertValues(
  invoiceId: Id,
  ctx: WorkspaceContext,
  lines: readonly DraftLineInput[],
): InsertedInvoiceLine[] {
  return lines.map((line, position) => {
    const amount = extend(line.unitPrice, line.quantity, LINE_ROUNDING);
    return {
      id: randomUUID(),
      workspaceId: ctx.workspaceId,
      invoiceId,
      position,
      kind: line.kind,
      projectId: line.projectId ?? null,
      taskId: line.taskId ?? null,
      expenseId: line.expenseId ?? null,
      description: line.description,
      quantity: decimalToString(line.quantity),
      unit: line.unit,
      unitPriceAmount: decimalToString(line.unitPrice.amount),
      unitPriceCurrency: line.unitPrice.currency,
      treatmentKind: line.treatment.kind,
      treatmentRate: line.treatment.kind === "rate" ? decimalToString(line.treatment.rate) : null,
      treatmentReference: treatmentReference(line.treatment),
      amountMinor: amount.amount,
      amountCurrency: amount.currency,
    };
  });
}

function lineEntryValues(
  ctx: WorkspaceContext,
  lineId: Id,
  entryIds: readonly Id[],
): readonly (typeof invoiceLineEntries.$inferInsert)[] {
  return entryIds.map((timeEntryId) => ({
    workspaceId: ctx.workspaceId,
    invoiceLineId: lineId,
    timeEntryId,
  }));
}

function draftHeaderValues(
  row: InvoiceRow,
  patch: DraftPatchInput,
): Partial<typeof invoices.$inferInsert> {
  const values: Partial<typeof invoices.$inferInsert> = {};
  if (patch.clientId !== undefined) values.clientId = patch.clientId;
  if (patch.taxProfileId !== undefined) values.taxProfileId = patch.taxProfileId;
  if (patch.issueDate !== undefined) values.issueDate = patch.issueDate;
  if (patch.periodFrom !== undefined) values.periodFrom = patch.periodFrom;
  if (patch.periodTo !== undefined) values.periodTo = patch.periodTo;
  if (patch.notes !== undefined) values.notes = patch.notes;
  if (patch.paymentTermsDays !== undefined) values.paymentTermsDays = patch.paymentTermsDays;
  if (patch.clientSnapshot !== undefined) values.clientSnapshot = patch.clientSnapshot;

  if (patch.issueDate !== undefined || patch.paymentTermsDays !== undefined) {
    const issueDate = patch.issueDate ?? row.issueDate;
    const terms =
      patch.paymentTermsDays === undefined ? row.paymentTermsDays : patch.paymentTermsDays;
    values.dueDate = dueDateFor(issueDate, terms);
  }
  return values;
}

function snapshotMismatch(reason: string): ConstraintViolationError {
  return new ConstraintViolationError({
    table: "invoices",
    constraint: `invoices_snapshot_matches_draft:${reason}`,
  });
}

function assertSnapshotMatchesDraft(
  storedLines: readonly InvoiceLineRow[],
  computation: InvoiceComputation,
): void {
  if (storedLines.length !== computation.lines.length) {
    throw snapshotMismatch("line-count");
  }

  storedLines.forEach((stored, index) => {
    const computed = computation.lines[index];
    if (computed === undefined) throw snapshotMismatch("line-count");
    if (stored.kind !== computed.kind) throw snapshotMismatch(`line-${index}-kind`);
    if (stored.unit !== computed.unit) throw snapshotMismatch(`line-${index}-unit`);
    if (stored.description !== computed.description) {
      throw snapshotMismatch(`line-${index}-description`);
    }
    if (!decimalEquals(decimal(stored.quantity), computed.quantity)) {
      throw snapshotMismatch(`line-${index}-quantity`);
    }
    if (!decimalEquals(decimal(stored.unitPriceAmount), computed.unitPrice.amount)) {
      throw snapshotMismatch(`line-${index}-unit-price`);
    }
    if (stored.unitPriceCurrency !== computed.unitPrice.currency) {
      throw snapshotMismatch(`line-${index}-currency`);
    }
    if (stored.treatmentKind !== computed.treatment.kind) {
      throw snapshotMismatch(`line-${index}-treatment`);
    }
    if (computed.treatment.kind === "rate") {
      if (
        stored.treatmentRate === null ||
        !decimalEquals(decimal(stored.treatmentRate), computed.treatment.rate)
      ) {
        throw snapshotMismatch(`line-${index}-treatment-rate`);
      }
    } else if (stored.treatmentRate !== null) {
      throw snapshotMismatch(`line-${index}-treatment-rate`);
    }
    if (computed.treatment.kind === "exempt" || computed.treatment.kind === "out-of-scope") {
      if ((stored.treatmentReference ?? null) !== (computed.treatment.reference ?? null)) {
        throw snapshotMismatch(`line-${index}-treatment-reference`);
      }
    }
    const validNets = ROUNDING_MODES.map((mode) =>
      extend(computed.unitPrice, computed.quantity, mode),
    );
    if (!validNets.some((net) => equals(net, computed.net))) {
      throw snapshotMismatch(`line-${index}-net`);
    }
  });
}

function computationHash(computation: InvoiceComputation): string {
  return createHash("sha256")
    .update(JSON.stringify(computationToJson(computation)), "utf8")
    .digest("hex");
}

/** Drafts, issued invoices, numbering, voiding and the immutable computation snapshot. */
export class InvoicesRepository extends WorkspaceRepository {
  async list(options: InvoiceListOptions = {}): Promise<Page<Invoice>> {
    const parsed = invoiceListOptionsSchema.parse(options);
    const limit = pageLimit(parsed.limit);
    const conditions: SQL[] = [eq(invoices.workspaceId, this.ctx.workspaceId)];

    if (parsed.clientId !== undefined) conditions.push(eq(invoices.clientId, parsed.clientId));
    if (parsed.status !== undefined) conditions.push(eq(invoices.status, parsed.status));
    if (parsed.documentKind !== undefined) {
      conditions.push(eq(invoices.documentKind, parsed.documentKind));
    }
    if (parsed.from !== undefined) conditions.push(gte(invoices.issueDate, parsed.from));
    if (parsed.to !== undefined) conditions.push(lte(invoices.issueDate, parsed.to));

    if (parsed.cursor !== undefined) {
      const cursor = decodeCursor(parsed.cursor);
      conditions.push(
        sql`(${invoices.issueDate}, ${invoices.id}) < (${cursor.issueDate}::date, ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(invoices)
      .where(and(...conditions))
      .orderBy(desc(invoices.issueDate), desc(invoices.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toInvoice(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<Invoice | null> {
    const [row] = await this.db
      .select()
      .from(invoices)
      .where(this.tenantWhere(invoices, z.uuid().parse(id)))
      .limit(1);
    return row === undefined ? null : toInvoice(row);
  }

  /** Decodes the stored snapshot of an issued or void invoice; never recomputes it. */
  async getComputation(id: Id): Promise<InvoiceComputation> {
    const parsedId = z.uuid().parse(id);
    const [row] = await this.db
      .select()
      .from(invoices)
      .where(this.tenantWhere(invoices, parsedId))
      .limit(1);
    const existing = this.requireRow(row, "invoice computation", parsedId);
    if (existing.status === "draft" || existing.computationJson === null) {
      throw new ConstraintViolationError({
        table: "invoices",
        constraint: "invoices_computation_requires_issued",
      });
    }

    const computation = computationFromJson(existing.computationJson);
    if (
      existing.computationHash !== null &&
      existing.computationHash.toLowerCase() !== computationHash(computation)
    ) {
      throw new ConstraintViolationError({
        table: "invoices",
        constraint: "invoices_computation_hash",
      });
    }
    return computation;
  }

  async createDraft(input: NewInvoiceDraft): Promise<Invoice> {
    const value = newInvoiceDraftSchema.parse(input);
    const invoiceId = randomUUID();
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(invoices)
          .values({
            id: invoiceId,
            workspaceId: this.ctx.workspaceId,
            clientId: value.clientId,
            taxProfileId: value.taxProfileId ?? null,
            status: "draft",
            documentKind: value.documentKind,
            issueDate: value.issueDate,
            periodFrom: value.periodFrom ?? null,
            periodTo: value.periodTo ?? null,
            currency: value.currency,
            clientSnapshot: value.clientSnapshot,
            notes: value.notes ?? null,
            paymentTermsDays: value.paymentTermsDays ?? null,
            dueDate: dueDateFor(value.issueDate, value.paymentTermsDays ?? null),
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .returning();
        const invoice = this.requireRow(created, "invoice", invoiceId);
        await this.insertLines(tx, invoice.id, value.lines);
        const draft = toInvoice(invoice);
        await writeAudit(tx, this.ctx, {
          action: "invoice.created",
          entityType: "invoice",
          entityId: draft.id,
          diff: { after: auditSnapshot(draft) },
        });
        return draft;
      }),
    );
  }

  async updateDraft(id: Id, patch: InvoiceDraftPatch): Promise<Invoice> {
    const parsedId = z.uuid().parse(id);
    const value = invoiceDraftPatchSchema.parse(patch);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, parsedId))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", parsedId);
        assertDraft(existing);

        const periodFrom = value.periodFrom === undefined ? existing.periodFrom : value.periodFrom;
        const periodTo = value.periodTo === undefined ? existing.periodTo : value.periodTo;
        if ((periodFrom === null) !== (periodTo === null)) {
          throw new ConstraintViolationError({
            table: "invoices",
            constraint: "invoices_period_pair",
          });
        }
        if (periodFrom !== null && periodTo !== null && periodTo < periodFrom) {
          throw new ConstraintViolationError({
            table: "invoices",
            constraint: "invoices_period_order",
          });
        }
        value.lines?.forEach((line, index) => {
          if (line.unitPrice.currency !== existing.currency) {
            throw new ConstraintViolationError({
              table: "invoice_lines",
              constraint: `invoice_lines_currency_matches:${index}`,
            });
          }
        });

        const [updated] = await tx
          .update(invoices)
          .set({ ...draftHeaderValues(existing, value), updatedBy: this.ctx.userId })
          .where(this.tenantWhere(invoices, parsedId))
          .returning();
        const invoice = this.requireRow(updated, "invoice", parsedId);

        if (value.lines !== undefined) {
          await tx
            .delete(invoiceLines)
            .where(
              and(
                eq(invoiceLines.workspaceId, this.ctx.workspaceId),
                eq(invoiceLines.invoiceId, parsedId),
              ),
            );
          await this.insertLines(tx, parsedId, value.lines);
        }
        const after = toInvoice(invoice);
        await writeAudit(tx, this.ctx, {
          action: "invoice.updated",
          entityType: "invoice",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(toInvoice(existing)),
            after: auditSnapshot(after),
            changed: definedPatchKeys(value),
          },
        });
        return after;
      }),
    );
  }

  /** Hard deletes a draft with its lines and provenance; issued invoices are never deleted. */
  async deleteDraft(id: Id): Promise<void> {
    const parsedId = z.uuid().parse(id);
    await guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, parsedId))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", parsedId);
        assertDraft(existing);

        const [deleted] = await tx
          .delete(invoices)
          .where(this.tenantWhere(invoices, parsedId))
          .returning({ id: invoices.id });
        this.requireRow(deleted, "invoice", parsedId);
        await writeAudit(tx, this.ctx, {
          action: "invoice.deleted",
          entityType: "invoice",
          entityId: parsedId,
          diff: { before: auditSnapshot(toInvoice(existing)) },
        });
      }),
    );
  }

  /** Locks the draft, allocates the next number and stores the snapshot atomically. */
  async issue(id: Id, input: IssueInvoiceInput): Promise<Invoice> {
    const parsedId = z.uuid().parse(id);
    const value = issueInvoiceSchema.parse(input);
    const computation = computationFromJson(value.snapshot.computation);
    const canonical = computationToJson(computation);
    const hash = computationHash(computation);
    if (hash !== value.snapshot.hash) throw snapshotMismatch("hash");
    if (value.snapshot.packId !== computation.pack.id) throw snapshotMismatch("pack-id");
    if (value.snapshot.packVersion !== computation.pack.version) {
      throw snapshotMismatch("pack-version");
    }
    if (value.snapshot.parametersId !== computation.parameters.id) {
      throw snapshotMismatch("parameters-id");
    }
    if (value.snapshot.parametersEffectiveFrom !== computation.parameters.effectiveFrom) {
      throw snapshotMismatch("parameters-effective-from");
    }
    if (value.issueDate !== computation.issueDate) throw snapshotMismatch("issue-date");
    if (String(value.numberYear) !== value.issueDate.slice(0, 4)) {
      throw new ConstraintViolationError({
        table: "invoices",
        constraint: "invoices_number_year_matches_issue_date",
      });
    }

    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, parsedId))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", parsedId);
        assertDraft(existing);

        if (existing.documentKind !== computation.documentKind) {
          throw snapshotMismatch("document-kind");
        }
        if (existing.currency !== computation.currency) {
          throw snapshotMismatch("currency");
        }

        const storedLines = await tx
          .select()
          .from(invoiceLines)
          .where(
            and(
              eq(invoiceLines.workspaceId, this.ctx.workspaceId),
              eq(invoiceLines.invoiceId, parsedId),
            ),
          )
          .orderBy(asc(invoiceLines.position));
        assertSnapshotMatchesDraft(storedLines, computation);

        const currency = assertCurrencyCode(existing.currency);
        const computedSubtotal = sum(
          computation.lines.map((line) => line.net),
          currency,
        );
        if (!equals(computedSubtotal, computation.subtotal)) {
          throw snapshotMismatch("line-total");
        }

        for (const [index, stored] of storedLines.entries()) {
          const computed = computation.lines[index];
          if (computed === undefined) throw snapshotMismatch("line-count");
          await tx
            .update(invoiceLines)
            .set({ amountMinor: computed.net.amount })
            .where(
              and(
                eq(invoiceLines.workspaceId, this.ctx.workspaceId),
                eq(invoiceLines.id, stored.id),
              ),
            );
        }

        const [counter] = await tx
          .insert(invoiceNumberCounters)
          .values({
            workspaceId: this.ctx.workspaceId,
            documentKind: existing.documentKind,
            year: value.numberYear,
            lastSequence: 1,
          })
          .onConflictDoUpdate({
            target: [
              invoiceNumberCounters.workspaceId,
              invoiceNumberCounters.documentKind,
              invoiceNumberCounters.year,
            ],
            set: {
              lastSequence: sql`${invoiceNumberCounters.lastSequence} + 1`,
              updatedAt: new Date(),
            },
          })
          .returning({ lastSequence: invoiceNumberCounters.lastSequence });
        const sequence = this.requireRow(
          counter,
          "invoice number counter",
          `${existing.documentKind}/${value.numberYear}`,
        ).lastSequence;
        const number = `${documentNumberPrefix(existing.documentKind)}-${value.numberYear}-${String(sequence).padStart(4, "0")}`;

        const [updated] = await tx
          .update(invoices)
          .set({
            status: "issued",
            issueDate: value.issueDate,
            dueDate: dueDateFor(value.issueDate, existing.paymentTermsDays),
            number,
            numberYear: value.numberYear,
            numberSequence: sequence,
            issuedAt: new Date(),
            issuedBy: this.ctx.userId,
            subtotalMinor: computation.subtotal.amount,
            taxTotalMinor: computation.taxTotal.amount,
            withholdingTotalMinor: computation.withholdingTotal.amount,
            totalMinor: computation.total.amount,
            netPayableMinor: computation.netPayable.amount,
            computationJson: canonical,
            computationFormattedJson: value.snapshot.formatted,
            computationHash: hash,
            packId: computation.pack.id,
            packVersion: computation.pack.version,
            parametersId: computation.parameters.id,
            parametersEffectiveFrom: computation.parameters.effectiveFrom,
            computedAt: new Date(value.snapshot.computedAt),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(invoices, parsedId))
          .returning();
        const issued = toInvoice(this.requireRow(updated, "invoice", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "invoice.issued",
          entityType: "invoice",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(toInvoice(existing)),
            after: auditSnapshot(issued),
            changed: snapshotChanges(auditSnapshot(toInvoice(existing)), auditSnapshot(issued)),
          },
        });
        return issued;
      }),
    );
  }

  /** Voiding keeps the number, lines and snapshot; it only records the allowed status fields. */
  async void(id: Id, input: VoidInvoiceInput): Promise<Invoice> {
    const parsedId = z.uuid().parse(id);
    const value = voidInvoiceSchema.parse(input);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, parsedId))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", parsedId);
        if (existing.status !== "issued") {
          throw new ConstraintViolationError({
            table: "invoices",
            constraint: "invoices_void_requires_issued",
          });
        }

        const [updated] = await tx
          .update(invoices)
          .set({
            status: "void",
            voidedAt: new Date(value.voidedAt),
            voidReason: value.reason,
            voidedBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(invoices, parsedId))
          .returning();
        const voided = toInvoice(this.requireRow(updated, "invoice", parsedId));
        const before = auditSnapshot(toInvoice(existing));
        const after = auditSnapshot(voided);
        await writeAudit(tx, this.ctx, {
          action: "invoice.voided",
          entityType: "invoice",
          entityId: parsedId,
          diff: {
            before,
            after,
            changed: [...new Set([...snapshotChanges(before, after), "voidReason"])],
          },
        });
        return voided;
      }),
    );
  }

  private async insertLines(
    tx: Queryable,
    invoiceId: Id,
    lines: readonly DraftLineInput[],
  ): Promise<void> {
    if (lines.length === 0) return;
    const rows = lineInsertValues(invoiceId, this.ctx, lines);
    await tx.insert(invoiceLines).values(rows);

    const provenance = rows.flatMap((row, index) =>
      lineEntryValues(this.ctx, row.id, lines[index]?.entryIds ?? []),
    );
    if (provenance.length > 0) await tx.insert(invoiceLineEntries).values(provenance);
  }
}
