import { PgDialect, pgTable, uuid } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { forWorkspace, WorkspaceRepository, type Queryable } from "./base.ts";
import type { WorkspaceContext } from "./context.ts";
import { InvalidWorkspaceContextError, NotFoundError } from "./errors.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const membershipId = "00000000-0000-4000-8000-000000000002";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId,
  role: "owner",
};

const sample = pgTable("sample", {
  id: uuid().primaryKey(),
  workspaceId: uuid("workspace_id").notNull(),
});

const transactionTarget = {
  transaction: () => Promise.reject(new Error("nested transactions are not used by the test")),
} as unknown as Queryable;

const database = {
  transaction: <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => fn(transactionTarget),
} as unknown as Queryable;

class SampleRepository extends WorkspaceRepository {
  where(id: string) {
    return this.tenantWhere(sample, id);
  }

  require(row: { readonly id: string } | undefined, id: string) {
    return this.requireRow(row, "sample", id);
  }
}

describe("forWorkspace", () => {
  it("binds the repository to the validated context", () => {
    const scope = forWorkspace(database, context);
    expect(scope.ctx).toEqual(context);

    const repository = scope.repository(SampleRepository);
    expect(repository).toBeInstanceOf(SampleRepository);
    expect(repository.ctx).toEqual(context);
  });

  it("rejects an invalid context before any query can run", () => {
    const invalid = { ...context, role: "superuser" } as unknown as WorkspaceContext;
    expect(() => forWorkspace(database, invalid)).toThrow(InvalidWorkspaceContextError);
  });

  it("scopes lookups by workspace and id, never by id alone", () => {
    const repository = forWorkspace(database, context).repository(SampleRepository);
    const query = new PgDialect().sqlToQuery(repository.where("row-1"));

    expect(query.sql).toContain('"sample"."workspace_id" =');
    expect(query.sql).toContain('"sample"."id" =');
    expect(query.params).toEqual([workspaceId, "row-1"]);
  });

  it("throws the typed not-found error for a missing row", () => {
    const repository = forWorkspace(database, context).repository(SampleRepository);
    expect(repository.require({ id: "row-1" }, "row-1")).toEqual({ id: "row-1" });
    expect(() => repository.require(undefined, "row-1")).toThrow(NotFoundError);
  });

  it("runs a callback on a transaction-scoped scope", async () => {
    const scope = forWorkspace(database, context);

    const result = await scope.transaction((inner) => {
      expect(inner.ctx).toEqual(context);
      expect(inner.repository(SampleRepository).ctx).toEqual(context);
      return Promise.resolve("committed");
    });

    expect(result).toBe("committed");
  });
});
