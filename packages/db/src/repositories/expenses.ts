import type { ExtraLine } from "@fairhour/core";
import {
  assertCurrencyCode,
  decimal,
  decimalToString,
  isDecimal,
  isMoney,
  isPrice,
  money,
  price,
  signDecimal,
  type Decimal,
  type Money,
  type Price,
} from "@fairhour/money";
import { and, desc, eq, gte, inArray, isNull, lt, lte, or } from "drizzle-orm";
import { z } from "zod";
import { expenses } from "../schema/expenses.ts";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository } from "./base.ts";
import type {
  ArchiveFields,
  AuditFields,
  Id,
  JsonObject,
  ListOptions,
  LocalDate,
  New,
  Patch,
} from "./context.ts";
import { NotFoundError, toRepositoryError } from "./errors.ts";

export type ExpenseKind = "expense" | "reimbursement" | "goods" | "mileage";
export type ExpenseUnit = "item" | "km";

const expenseKindSchema = z.enum(["expense", "reimbursement", "goods", "mileage"]);
const expenseUnitSchema = z.enum(["item", "km"]);
const decimalValueSchema = z.custom<Decimal>((value) => isDecimal(value), {
  error: "Expected an exact Decimal",
});
const moneyValueSchema = z.custom<Money>((value) => isMoney(value), {
  error: "Expected an exact Money",
});
const priceValueSchema = z.custom<Price>((value) => isPrice(value), {
  error: "Expected an exact Price",
});

/** An expense, reimbursement, goods or mileage line. */
export interface Expense extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly clientId: Id | null;
  readonly projectId: Id | null;
  readonly taskId: Id | null;
  readonly kind: ExpenseKind;
  readonly spentOn: LocalDate;
  readonly description: string;
  readonly quantity: Decimal;
  readonly unit: ExpenseUnit;
  readonly unitPrice: Price;
  readonly amount: Money;
  readonly billable: boolean;
  readonly notes: string | null;
}

const expenseFieldsSchema = z.object({
  clientId: z.uuid().nullable(),
  projectId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
  kind: expenseKindSchema,
  spentOn: z.iso.date(),
  description: z.string().min(1).max(1000),
  quantity: decimalValueSchema,
  unit: expenseUnitSchema,
  unitPrice: priceValueSchema,
  amount: moneyValueSchema,
  billable: z.boolean(),
  notes: z.string().nullable(),
});

const createExpenseSchema = expenseFieldsSchema.superRefine((input, ctx) => {
  if (signDecimal(input.quantity) < 0) {
    ctx.addIssue({ code: "custom", path: ["quantity"], message: "Quantity cannot be negative" });
  }
  if (signDecimal(input.unitPrice.amount) < 0) {
    ctx.addIssue({
      code: "custom",
      path: ["unitPrice", "amount"],
      message: "Unit price cannot be negative",
    });
  }
  if (input.amount.amount < 0n) {
    ctx.addIssue({ code: "custom", path: ["amount"], message: "Amount cannot be negative" });
  }
  if (input.amount.currency !== input.unitPrice.currency) {
    ctx.addIssue({
      code: "custom",
      path: ["amount", "currency"],
      message: "Amount and unit price must use the same currency",
    });
  }
  if (input.taskId !== null && input.projectId === null) {
    ctx.addIssue({
      code: "custom",
      path: ["taskId"],
      message: "A task requires a project",
    });
  }
  if (input.kind === "mileage" && input.unit !== "km") {
    ctx.addIssue({ code: "custom", path: ["unit"], message: "A mileage line uses km" });
  }
  if (input.kind !== "mileage" && input.unit !== "item") {
    ctx.addIssue({ code: "custom", path: ["unit"], message: "A non-mileage line uses items" });
  }
});

const expensePatchSchema = expenseFieldsSchema.partial();

const expenseListOptionsSchema = z
  .object({
    limit: z.number().int().min(1).max(200).optional(),
    cursor: z.string().optional(),
    includeArchived: z.boolean().optional(),
    clientId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    kind: expenseKindSchema.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.from !== undefined && input.to !== undefined && input.from > input.to) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
    }
  });

function toExpense(row: typeof expenses.$inferSelect): Expense {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    clientId: row.clientId,
    projectId: row.projectId,
    taskId: row.taskId,
    kind: expenseKindSchema.parse(row.kind),
    spentOn: row.spentOn,
    description: row.description,
    quantity: decimal(row.quantity),
    unit: expenseUnitSchema.parse(row.unit),
    unitPrice: price(row.unitPriceAmount, assertCurrencyCode(row.unitPriceCurrency)),
    amount: money(row.amountMinor, assertCurrencyCode(row.amountCurrency)),
    billable: row.billable,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    archivedBy: row.archivedBy,
  };
}

function toNewExpense(expense: Expense): New<Expense> {
  return {
    clientId: expense.clientId,
    projectId: expense.projectId,
    taskId: expense.taskId,
    kind: expense.kind,
    spentOn: expense.spentOn,
    description: expense.description,
    quantity: expense.quantity,
    unit: expense.unit,
    unitPrice: expense.unitPrice,
    amount: expense.amount,
    billable: expense.billable,
    notes: expense.notes,
  };
}

function toExpenseColumns(input: New<Expense>) {
  return {
    clientId: input.clientId ?? null,
    projectId: input.projectId ?? null,
    taskId: input.taskId ?? null,
    kind: input.kind,
    spentOn: input.spentOn,
    description: input.description,
    quantity: decimalToString(input.quantity),
    unit: input.unit,
    unitPriceAmount: decimalToString(input.unitPrice.amount),
    unitPriceCurrency: input.unitPrice.currency,
    amountMinor: input.amount.amount,
    amountCurrency: input.amount.currency,
    billable: input.billable,
    notes: input.notes ?? null,
  };
}

function encodeCursor(expense: Expense): string {
  return `${expense.spentOn}|${expense.id}`;
}

function decodeCursor(cursor: string): { readonly spentOn: LocalDate; readonly id: Id } {
  const [spentOn, id, ...rest] = cursor.split("|");
  if (spentOn === undefined || id === undefined || rest.length > 0) {
    throw new z.ZodError([
      { code: "custom", message: "Invalid expense cursor", path: ["cursor"], input: cursor },
    ]);
  }
  return { spentOn: z.iso.date().parse(spentOn), id: z.uuid().parse(id) };
}

function auditSnapshot(expense: Expense): JsonObject {
  return {
    id: expense.id,
    clientId: expense.clientId,
    projectId: expense.projectId,
    taskId: expense.taskId,
    kind: expense.kind,
    spentOn: expense.spentOn,
    quantity: decimalToString(expense.quantity),
    unit: expense.unit,
    unitPrice: {
      amount: decimalToString(expense.unitPrice.amount),
      currency: expense.unitPrice.currency,
    },
    amount: { amount: expense.amount.amount.toString(), currency: expense.amount.currency },
    billable: expense.billable,
    archivedAt: expense.archivedAt,
  };
}

function toExtraLine(expense: Expense): ExtraLine {
  if (expense.kind === "mileage") {
    return {
      kind: "mileage",
      id: expense.id,
      description: expense.description,
      kilometres: expense.quantity,
      ratePerKm: expense.unitPrice,
    };
  }
  return {
    kind: expense.kind,
    id: expense.id,
    description: expense.description,
    quantity: expense.quantity,
    unitPrice: expense.unitPrice,
  };
}

async function mapWriteError<T>(operation: () => Promise<T>): Promise<T> {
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

/** Expenses and mileage lines, with listing filters and invoice-draft mapping. */
export class ExpensesRepository extends WorkspaceRepository {
  async list(
    options: ListOptions & {
      readonly clientId?: Id;
      readonly projectId?: Id;
      readonly from?: LocalDate;
      readonly to?: LocalDate;
      readonly kind?: ExpenseKind;
    } = {},
  ): Promise<{ readonly items: readonly Expense[]; readonly nextCursor: string | null }> {
    const parsed = expenseListOptionsSchema.parse(options);
    const limit = Math.min(parsed.limit ?? 50, 200);
    const conditions = [eq(expenses.workspaceId, this.ctx.workspaceId)];
    if (parsed.includeArchived !== true) conditions.push(isNull(expenses.archivedAt));
    if (parsed.clientId !== undefined) conditions.push(eq(expenses.clientId, parsed.clientId));
    if (parsed.projectId !== undefined) conditions.push(eq(expenses.projectId, parsed.projectId));
    if (parsed.from !== undefined) conditions.push(gte(expenses.spentOn, parsed.from));
    if (parsed.to !== undefined) conditions.push(lte(expenses.spentOn, parsed.to));
    if (parsed.kind !== undefined) conditions.push(eq(expenses.kind, parsed.kind));
    if (parsed.cursor !== undefined) {
      const cursor = decodeCursor(parsed.cursor);
      const afterCursor = or(
        lt(expenses.spentOn, cursor.spentOn),
        and(eq(expenses.spentOn, cursor.spentOn), lt(expenses.id, cursor.id)),
      );
      if (afterCursor !== undefined) conditions.push(afterCursor);
    }

    const rows = await this.db
      .select()
      .from(expenses)
      .where(and(...conditions))
      .orderBy(desc(expenses.spentOn), desc(expenses.id))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(toExpense);
    const last = items.at(-1);
    return {
      items,
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<Expense | null> {
    const [row] = await this.db
      .select()
      .from(expenses)
      .where(this.tenantWhere(expenses, z.uuid().parse(id)))
      .limit(1);
    return row === undefined ? null : toExpense(row);
  }

  async create(input: New<Expense>): Promise<Expense> {
    const parsed = createExpenseSchema.parse(input);
    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(expenses)
          .values({
            workspaceId: this.ctx.workspaceId,
            ...toExpenseColumns(parsed),
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .returning();
        const created = toExpense(this.requireRow(row, "expense", parsed.description));
        await writeAudit(tx, this.ctx, {
          action: "expense.created",
          entityType: "expense",
          entityId: created.id,
          diff: { after: auditSnapshot(created) },
        });
        return created;
      }),
    );
  }

  async update(id: Id, patch: Patch<Expense>): Promise<Expense> {
    const parsedId = z.uuid().parse(id);
    const changes = expensePatchSchema.parse(patch);
    const defined: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(changes)) {
      if (value !== undefined) defined[key] = value;
    }
    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [existingRow] = await tx
          .select()
          .from(expenses)
          .where(this.tenantWhere(expenses, parsedId))
          .for("update")
          .limit(1);
        const existing = toExpense(this.requireRow(existingRow, "expense", parsedId));
        const merged = createExpenseSchema.parse({ ...toNewExpense(existing), ...defined });

        const [row] = await tx
          .update(expenses)
          .set({
            ...toExpenseColumns(merged),
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(expenses, parsedId))
          .returning();
        const after = toExpense(this.requireRow(row, "expense", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "expense.updated",
          entityType: "expense",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(existing),
            after: auditSnapshot(after),
            changed: Object.keys(defined),
          },
        });
        return after;
      }),
    );
  }

  async archive(id: Id): Promise<Expense> {
    const parsedId = z.uuid().parse(id);
    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [existingRow] = await tx
          .select()
          .from(expenses)
          .where(this.tenantWhere(expenses, parsedId))
          .for("update")
          .limit(1);
        const before = toExpense(this.requireRow(existingRow, "expense", parsedId));
        const [row] = await tx
          .update(expenses)
          .set({
            archivedAt: new Date(),
            archivedBy: this.ctx.userId,
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(expenses, parsedId))
          .returning();
        const after = toExpense(this.requireRow(row, "expense", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "expense.archived",
          entityType: "expense",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: ["archivedAt"],
          },
        });
        return after;
      }),
    );
  }

  async restore(id: Id): Promise<Expense> {
    const parsedId = z.uuid().parse(id);
    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [existingRow] = await tx
          .select()
          .from(expenses)
          .where(this.tenantWhere(expenses, parsedId))
          .for("update")
          .limit(1);
        const before = toExpense(this.requireRow(existingRow, "expense", parsedId));
        const [row] = await tx
          .update(expenses)
          .set({
            archivedAt: null,
            archivedBy: null,
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(expenses, parsedId))
          .returning();
        const after = toExpense(this.requireRow(row, "expense", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "expense.restored",
          entityType: "expense",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: ["archivedAt"],
          },
        });
        return after;
      }),
    );
  }

  async delete(id: Id): Promise<void> {
    const parsedId = z.uuid().parse(id);
    await mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .delete(expenses)
          .where(this.tenantWhere(expenses, parsedId))
          .returning();
        const before = toExpense(this.requireRow(row, "expense", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "expense.deleted",
          entityType: "expense",
          entityId: parsedId,
          diff: { before: auditSnapshot(before) },
        });
      }),
    );
  }

  /** Maps stored expenses to the `ExtraLine` values `buildInvoiceDraft` accepts. */
  async toExtraLines(ids: readonly Id[]): Promise<readonly ExtraLine[]> {
    const parsedIds = z.array(z.uuid()).parse(ids);
    if (parsedIds.length === 0) return [];

    const rows = await this.db
      .select()
      .from(expenses)
      .where(and(eq(expenses.workspaceId, this.ctx.workspaceId), inArray(expenses.id, parsedIds)));
    const byId = new Map(rows.map((row) => [row.id, toExpense(row)]));
    return parsedIds.map((id) => {
      const expense = byId.get(id);
      if (expense === undefined) throw new NotFoundError("expense", id);
      return toExtraLine(expense);
    });
  }
}
