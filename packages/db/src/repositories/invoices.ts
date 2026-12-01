import { createHash, randomUUID } from "node:crypto";
import {
  assertCurrencyCode,
  decimal,
  decimalEquals,
  decimalToString,
  extend,
  isCurrencyCode,
  isDecimal,
  isPrice,
  money,
} from "@fairhour/money";
import type { Decimal, Money, Price } from "@fairhour/money";
import {
  InvoiceComputationJsonSchema,
  addDays,
  computationFromJson,
  computationToJson,
  isIsoDate,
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
const jsonObjectSchema = z.record(z.string(), z.unknown());
const nullableText = z.string().nullable();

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
    if (line.taskId !== undefined && line.taskId !== null && !line.projectId) {
      ctx.addIssue({
        code: "custom",
        message: "A task line requires its project",
        path: ["projectId"],
      });
    }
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
  formatted: z.record(z.string(), z.unknown()),
  hash: z.string().regex(/^[0-9a-f]{64}$/, "Expected a lowercase SHA-256 hex digest"),
  computedAt: instantSchema,
  packId: z.string().min(1).max(32),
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
  reason: z.string().refine((value) => value.trim() !== "", "A void reason is required"),
});

type InvoiceRow = typeof invoices.$inferSelect;
type InvoiceLineRow = typeof invoiceLines.$inferSelect;
type DraftLineInput = z.infer<typeof draftLineSchema>;
type DraftPatchInput = z.infer<typeof invoiceDraftPatchSchema>;

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const LINE_ROUNDING = "halfUp" as const;

const cursorSchema = z.object({ issueDate: z.iso.date(), id: z.uuid() });

function guard<T>(operation: () => Promise<T>): Promise<T> {
  return operation().catch((error: unknown) => {
    // Drizzle wraps driver failures in a query error; the Postgres error is its cause.
    let current: unknown = error;
    for (let depth = 0; depth < 5; depth += 1) {
      const mapped = toRepositoryError(current);
      if (mapped !== null) throw mapped;
      if (!(current instanceof Error)) break;
      current = current.cause;
    }
    throw error;
  });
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
        : (row.computationFormattedJson as Readonly<Record<string, unknown>>),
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
): readonly (typeof invoiceLines.$inferInsert)[] {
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
  });
}

function hashComputation(computation: InvoiceComputation): string {
  return createHash("sha256")
    .update(JSON.stringify(computationToJson(computation)), "utf8")
    .digest("hex");
}

/** Drafts, issued invoices, numbering, voiding and the immutable computation snapshot. */
export class InvoicesRepository extends WorkspaceRepository {
  async list(options: InvoiceListOptions = {}): Promise<Page<Invoice>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [eq(invoices.workspaceId, this.ctx.workspaceId)];

    if (options.clientId !== undefined) conditions.push(eq(invoices.clientId, options.clientId));
    if (options.status !== undefined) conditions.push(eq(invoices.status, options.status));
    if (options.documentKind !== undefined) {
      conditions.push(eq(invoices.documentKind, options.documentKind));
    }
    if (options.from !== undefined) conditions.push(gte(invoices.issueDate, options.from));
    if (options.to !== undefined) conditions.push(lte(invoices.issueDate, options.to));

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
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
      .where(this.tenantWhere(invoices, id))
      .limit(1);
    return row === undefined ? null : toInvoice(row);
  }

  /** Decodes the stored snapshot of an issued or void invoice; never recomputes it. */
  async getComputation(id: Id): Promise<InvoiceComputation> {
    const [row] = await this.db
      .select()
      .from(invoices)
      .where(this.tenantWhere(invoices, id))
      .limit(1);
    const existing = this.requireRow(row, "invoice computation", id);
    if (existing.status === "draft" || existing.computationJson === null) {
      throw new ConstraintViolationError({
        table: "invoices",
        constraint: "invoices_computation_requires_issued",
      });
    }

    const computation = computationFromJson(existing.computationJson);
    if (
      existing.computationHash !== null &&
      existing.computationHash.toLowerCase() !== hashComputation(computation)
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
        return toInvoice(invoice);
      }),
    );
  }

  async updateDraft(id: Id, patch: InvoiceDraftPatch): Promise<Invoice> {
    const value = invoiceDraftPatchSchema.parse(patch);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, id))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", id);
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
          .where(this.tenantWhere(invoices, id))
          .returning();
        const invoice = this.requireRow(updated, "invoice", id);

        if (value.lines !== undefined) {
          await tx
            .delete(invoiceLines)
            .where(
              and(
                eq(invoiceLines.workspaceId, this.ctx.workspaceId),
                eq(invoiceLines.invoiceId, id),
              ),
            );
          await this.insertLines(tx, id, value.lines);
        }
        return toInvoice(invoice);
      }),
    );
  }

  /** Hard deletes a draft with its lines and provenance; issued invoices are never deleted. */
  async deleteDraft(id: Id): Promise<void> {
    await guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, id))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", id);
        assertDraft(existing);

        const [deleted] = await tx
          .delete(invoices)
          .where(this.tenantWhere(invoices, id))
          .returning({ id: invoices.id });
        this.requireRow(deleted, "invoice", id);
      }),
    );
  }

  /** Locks the draft, allocates the next number and stores the snapshot atomically. */
  async issue(id: Id, input: IssueInvoiceInput): Promise<Invoice> {
    const value = issueInvoiceSchema.parse(input);
    const computation = computationFromJson(value.snapshot.computation);

    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, id))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", id);
        assertDraft(existing);

        if (value.issueDate !== computation.issueDate) {
          throw snapshotMismatch("issue-date");
        }
        if (existing.documentKind !== computation.documentKind) {
          throw snapshotMismatch("document-kind");
        }
        if (existing.currency !== computation.currency) {
          throw snapshotMismatch("currency");
        }
        if (String(value.numberYear) !== value.issueDate.slice(0, 4)) {
          throw new ConstraintViolationError({
            table: "invoices",
            constraint: "invoices_number_year_matches_issue_date",
          });
        }

        const storedLines = await tx
          .select()
          .from(invoiceLines)
          .where(
            and(eq(invoiceLines.workspaceId, this.ctx.workspaceId), eq(invoiceLines.invoiceId, id)),
          )
          .orderBy(asc(invoiceLines.position));
        assertSnapshotMatchesDraft(storedLines, computation);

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
        const number = `${value.numberYear}-${String(sequence).padStart(4, "0")}`;

        const [updated] = await tx
          .update(invoices)
          .set({
            status: "issued",
            issueDate: value.issueDate,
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
            computationJson: value.snapshot.computation,
            computationFormattedJson: value.snapshot.formatted,
            computationHash: value.snapshot.hash,
            packId: value.snapshot.packId,
            packVersion: value.snapshot.packVersion,
            parametersId: value.snapshot.parametersId,
            parametersEffectiveFrom: value.snapshot.parametersEffectiveFrom,
            computedAt: new Date(value.snapshot.computedAt),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(invoices, id))
          .returning();
        return toInvoice(this.requireRow(updated, "invoice", id));
      }),
    );
  }

  /** Voiding keeps the number, lines and snapshot; it only records the allowed status fields. */
  async void(id: Id, input: VoidInvoiceInput): Promise<Invoice> {
    const value = voidInvoiceSchema.parse(input);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoices)
          .where(this.tenantWhere(invoices, id))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "invoice", id);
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
          .where(this.tenantWhere(invoices, id))
          .returning();
        return toInvoice(this.requireRow(updated, "invoice", id));
      }),
    );
  }

  private async insertLines(
    tx: Queryable,
    invoiceId: Id,
    lines: readonly DraftLineInput[],
  ): Promise<void> {
    if (lines.length === 0) return;
    const rows = lineInsertValues(invoiceId, this.ctx, lines).map((row) => ({
      ...row,
      id: row.id ?? randomUUID(),
    }));
    await tx.insert(invoiceLines).values(rows);

    const provenance = rows.flatMap((row, index) =>
      lineEntryValues(this.ctx, row.id, lines[index]?.entryIds ?? []),
    );
    if (provenance.length > 0) await tx.insert(invoiceLineEntries).values(provenance);
  }
}
