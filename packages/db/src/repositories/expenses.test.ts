import { decimal, decimalToString, money, price } from "@fairhour/money";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { PostgresError } from "postgres";
import { describe, expect, it } from "vitest";
import { fakeDatabase } from "../../test/fake-database.ts";
import type { expenses } from "../schema/expenses.ts";
import { forWorkspace } from "./base.ts";
import type { Patch, WorkspaceContext, New } from "./context.ts";
import { NotFoundError, ReferencedRowError, ConflictError } from "./errors.ts";
import { ExpensesRepository, type Expense } from "./expenses.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const clientId = "00000000-0000-4000-8000-000000000002";
const projectId = "00000000-0000-4000-8000-000000000003";
const expenseId = "00000000-0000-4000-8000-000000000004";
const taskId = "00000000-0000-4000-8000-000000000005";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId: "00000000-0000-4000-8000-000000000006",
  role: "owner",
};

function expenseRow(
  overrides: Partial<typeof expenses.$inferSelect> = {},
): typeof expenses.$inferSelect {
  return {
    id: expenseId,
    workspaceId,
    clientId,
    projectId,
    taskId: null,
    kind: "expense",
    spentOn: "2026-01-01",
    description: "Hotel",
    quantity: "1.00000000",
    unit: "item",
    unitPriceAmount: "10.00000000",
    unitPriceCurrency: "EUR",
    amountMinor: 1000n,
    amountCurrency: "EUR",
    billable: true,
    notes: null,
    createdAt: new Date("2026-01-01T10:00:00Z"),
    updatedAt: new Date("2026-01-01T10:00:00Z"),
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function input(overrides: Partial<New<Expense>> = {}): New<Expense> {
  return {
    clientId,
    projectId,
    taskId: null,
    kind: "expense",
    spentOn: "2026-01-01",
    description: "Hotel",
    quantity: decimal("1"),
    unit: "item",
    unitPrice: price("10", "EUR"),
    amount: money(1000n, "EUR"),
    billable: true,
    notes: null,
    ...overrides,
  };
}

function repository(...results: Parameters<typeof fakeDatabase>): ExpensesRepository {
  return forWorkspace(fakeDatabase(...results).db, context).repository(ExpensesRepository);
}

describe("expenses repository mapping", () => {
  it.each(["expense", "reimbursement", "goods", "mileage"] as const)(
    "maps a stored %s row",
    async (kind) => {
      const expense = await repository([
        expenseRow({
          kind,
          unit: kind === "mileage" ? "km" : "item",
          quantity: "120.50000000",
          unitPriceAmount: "0.42530000",
          amountMinor: 5125n,
          notes: "note",
          archivedAt: new Date("2026-02-01T00:00:00Z"),
          archivedBy: "user-2",
        }),
      ]).get(expenseId);
      expect(expense).toMatchObject({
        id: expenseId,
        kind,
        unit: kind === "mileage" ? "km" : "item",
        spentOn: "2026-01-01",
        notes: "note",
        createdAt: "2026-01-01T10:00:00.000Z",
        archivedAt: "2026-02-01T00:00:00.000Z",
        archivedBy: "user-2",
      });
      expect(decimalToString(expense?.quantity ?? decimal("0"))).toBe("120.50000000");
      expect(decimalToString(expense?.unitPrice.amount ?? decimal("0"))).toBe("0.42530000");
    },
  );

  it("returns null for a missing row", async () => {
    expect(await repository([]).get(expenseId)).toBeNull();
  });
});

describe("expenses repository listing", () => {
  it("lists with every filter and a valid cursor", async () => {
    const page = await repository([expenseRow()]).list({
      clientId,
      projectId,
      from: "2026-01-01",
      to: "2026-01-02",
      kind: "expense",
      includeArchived: true,
      cursor: `2026-01-02|${expenseId}`,
      limit: 200,
    });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  it("builds the next cursor when more rows exist", async () => {
    const page = await repository([
      expenseRow({ id: expenseId, spentOn: "2026-01-02" }),
      expenseRow({ id: taskId, spentOn: "2026-01-01" }),
    ]).list({ limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe(`2026-01-02|${expenseId}`);
  });

  it("returns no cursor for an empty page", async () => {
    const page = await repository([]).list();
    expect(page).toEqual({ items: [], nextCursor: null });
  });

  it("rejects an inverted range and a malformed cursor", async () => {
    await expect(repository().list({ from: "2026-02-01", to: "2026-01-01" })).rejects.toThrow(
      /from must not be after to/,
    );
    await expect(repository().list({ cursor: "not-a-cursor" })).rejects.toThrow(
      /Invalid expense cursor/,
    );
    await expect(repository().list({ cursor: `2026-01-01|${expenseId}|extra` })).rejects.toThrow(
      /Invalid expense cursor/,
    );
  });
});

describe("expenses repository writes", () => {
  it("creates an expense and maps duplicate or constraint failures", async () => {
    const created = await repository([expenseRow()]).create(input());
    expect(created.id).toBe(expenseId);

    await expect(
      repository(
        new DrizzleQueryError(
          "insert",
          [],
          new PostgresError({
            code: "23505",
            table_name: "expenses",
            constraint_name: "expenses_pkey",
          }),
        ),
      ).create(input()),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("rejects invalid expense values", async () => {
    await expect(repository().create(input({ quantity: decimal("-1") }))).rejects.toThrow(
      /Quantity cannot be negative/,
    );
    await expect(repository().create(input({ unitPrice: price("-1", "EUR") }))).rejects.toThrow(
      /Unit price cannot be negative/,
    );
    await expect(repository().create(input({ amount: money(-1n, "EUR") }))).rejects.toThrow(
      /Amount cannot be negative/,
    );
    await expect(repository().create(input({ amount: money(1n, "USD") }))).rejects.toThrow(
      /same currency/,
    );
    await expect(repository().create(input({ projectId: null, taskId }))).rejects.toThrow(
      /task requires a project/,
    );
    await expect(repository().create(input({ kind: "mileage", unit: "item" }))).rejects.toThrow(
      /mileage line uses km/,
    );
    await expect(repository().create(input({ kind: "expense", unit: "km" }))).rejects.toThrow(
      /non-mileage line uses items/,
    );
  });

  it("updates a patch on top of the stored row", async () => {
    const updated = await repository(
      [expenseRow()],
      [expenseRow({ description: "Updated", notes: "kept" })],
    ).update(expenseId, { description: "Updated", notes: undefined } as unknown as Patch<Expense>);
    expect(updated.description).toBe("Updated");
    expect(updated.notes).toBe("kept");
  });

  it("throws a not-found error when updating a missing row", async () => {
    await expect(repository([]).update(expenseId, { notes: null })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("archives and restores an expense", async () => {
    const archived = await repository(
      [expenseRow()],
      [expenseRow({ archivedAt: new Date("2026-02-01T00:00:00Z") })],
    ).archive(expenseId);
    expect(archived.archivedAt).toBe("2026-02-01T00:00:00.000Z");
    await expect(repository([]).archive(expenseId)).rejects.toBeInstanceOf(NotFoundError);

    const restored = await repository(
      [expenseRow({ archivedAt: new Date("2026-02-01T00:00:00Z") })],
      [expenseRow()],
    ).restore(expenseId);
    expect(restored.archivedAt).toBeNull();
    await expect(repository([]).restore(expenseId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes an expense and maps missing rows and foreign keys", async () => {
    await expect(repository([expenseRow()]).delete(expenseId)).resolves.toBeUndefined();
    await expect(repository([]).delete(expenseId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repository(
        new DrizzleQueryError(
          "delete",
          [],
          new PostgresError({ code: "23503", table_name: "expenses" }),
        ),
      ).delete(expenseId),
    ).rejects.toBeInstanceOf(ReferencedRowError);
  });
});

describe("expenses repository invoice lines", () => {
  it("returns an empty list without querying for no ids", async () => {
    expect(await repository().toExtraLines([])).toEqual([]);
  });

  it("maps rows in the requested order", async () => {
    const lines = await repository([
      expenseRow({ id: taskId, kind: "mileage", unit: "km", description: "Mileage" }),
      expenseRow({ id: expenseId, kind: "reimbursement", description: "Reimbursement" }),
    ]).toExtraLines([expenseId, taskId]);
    expect(lines.map((line) => line.id)).toEqual([expenseId, taskId]);
    expect(lines[0]?.kind).toBe("reimbursement");
    expect(lines[1]?.kind).toBe("mileage");
  });

  it("throws for an expense outside the workspace", async () => {
    await expect(repository([expenseRow()]).toExtraLines([taskId])).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
