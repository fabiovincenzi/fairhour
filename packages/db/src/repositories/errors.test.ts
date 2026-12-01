import { PostgresError } from "postgres";
import { describe, expect, it } from "vitest";
import {
  ConflictError,
  ConstraintViolationError,
  InvalidWorkspaceContextError,
  NotFoundError,
  ReferencedRowError,
  toRepositoryError,
} from "./errors.ts";

describe("repository errors", () => {
  it("carries the entity and id of a missing row", () => {
    const error = new NotFoundError("client", "0190f3b0-0000-4000-8000-000000000001");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("NotFoundError");
    expect(error.code).toBe("not-found");
    expect(error.entity).toBe("client");
    expect(error.id).toBe("0190f3b0-0000-4000-8000-000000000001");
    expect(error.message).toContain("was not found");
  });

  it("describes referenced rows with or without details", () => {
    const empty = new ReferencedRowError();
    expect(empty.entity).toBeNull();
    expect(empty.id).toBeNull();
    expect(empty.table).toBeNull();
    expect(empty.constraint).toBeNull();

    const detailed = new ReferencedRowError({
      entity: "project",
      id: "p1",
      table: "tasks",
      constraint: "tasks_workspace_project_fk",
    });
    expect(detailed.code).toBe("referenced-row");
    expect(detailed.entity).toBe("project");
    expect(detailed.id).toBe("p1");
    expect(detailed.table).toBe("tasks");
    expect(detailed.constraint).toBe("tasks_workspace_project_fk");
  });

  it("marks serialization conflicts as retryable", () => {
    expect(new ConflictError().retryable).toBe(false);
    const conflict = new ConflictError({ table: "tags", constraint: "tags_pkey", retryable: true });
    expect(conflict.code).toBe("conflict");
    expect(conflict.table).toBe("tags");
    expect(conflict.constraint).toBe("tags_pkey");
    expect(conflict.retryable).toBe(true);
  });

  it("carries the failed constraint", () => {
    expect(new ConstraintViolationError().constraint).toBeNull();
    const violation = new ConstraintViolationError({
      table: "clients",
      constraint: "clients_country_format",
    });
    expect(violation.code).toBe("constraint-violation");
    expect(violation.table).toBe("clients");
    expect(violation.constraint).toBe("clients_country_format");
  });

  it("lists invalid workspace context issues without exposing values", () => {
    const error = new InvalidWorkspaceContextError(["role: invalid option", "(root): required"]);
    expect(error.name).toBe("InvalidWorkspaceContextError");
    expect(error.code).toBe("invalid-workspace-context");
    expect(error.issues).toEqual(["role: invalid option", "(root): required"]);
    expect(error.message).toContain("role: invalid option");
  });
});

describe("toRepositoryError", () => {
  it("maps a unique violation to a conflict", () => {
    const mapped = toRepositoryError(
      new PostgresError({
        code: "23505",
        table_name: "tags",
        constraint_name: "tags_workspace_name_unique",
      }),
    );
    expect(mapped).toBeInstanceOf(ConflictError);
    expect(mapped?.code).toBe("conflict");
    expect((mapped as ConflictError).constraint).toBe("tags_workspace_name_unique");
  });

  it("maps a foreign key violation to a referenced row", () => {
    const mapped = toRepositoryError(
      new PostgresError({
        code: "23503",
        table_name: "projects",
        constraint_name: "projects_workspace_client_fk",
      }),
    );
    expect(mapped).toBeInstanceOf(ReferencedRowError);
    expect((mapped as ReferencedRowError).table).toBe("projects");
  });

  it.each(["23502", "23514", "22P02"])("maps %s to a constraint violation", (code) => {
    const mapped = toRepositoryError(
      new PostgresError({
        code,
        table_name: "clients",
        constraint_name: "clients_currency_format",
      }),
    );
    expect(mapped).toBeInstanceOf(ConstraintViolationError);
    expect((mapped as ConstraintViolationError).constraint).toBe("clients_currency_format");
  });

  it.each(["40001", "40P01"])("maps %s to a retryable conflict", (code) => {
    const mapped = toRepositoryError(new PostgresError({ code }));
    expect(mapped).toBeInstanceOf(ConflictError);
    expect((mapped as ConflictError).retryable).toBe(true);
  });

  it("returns null for unknown postgres errors and other values", () => {
    expect(toRepositoryError(new PostgresError({ code: "08000" }))).toBeNull();
    expect(toRepositoryError(new Error("not postgres"))).toBeNull();
    expect(toRepositoryError("boom")).toBeNull();
  });
});
