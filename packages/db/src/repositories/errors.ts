import { PostgresError } from "postgres";

/** Stable codes callers and the API error mapper can narrow on. */
export type RepositoryErrorCode =
  | "not-found"
  | "referenced-row"
  | "conflict"
  | "constraint-violation"
  | "invalid-workspace-context"
  | "last-owner"
  | "invalid-invitation";

/**
 * Base class of every expected data-layer failure. A repository throws these instead of leaking a
 * driver error, so the API can map them to HTTP responses without parsing messages.
 */
export abstract class RepositoryError extends Error {
  /**
   * The class name as a literal, written out in each subclass: `new.target.name` is mangled by
   * minifiers, and an error name that changes between builds is useless in logs.
   */
  abstract override readonly name: string;
  abstract readonly code: RepositoryErrorCode;

  protected constructor(message: string) {
    super(message);
  }
}

/** A row was not found in the repository's workspace, or is hidden by a soft delete. */
export class NotFoundError extends RepositoryError {
  override readonly name = "NotFoundError";
  readonly code = "not-found";
  readonly entity: string;
  readonly id: string;

  constructor(entity: string, id: string) {
    super(`${entity} ${id} was not found in this workspace`);
    this.entity = entity;
    this.id = id;
  }
}

export interface ReferencedRowDetails {
  readonly entity?: string;
  readonly id?: string;
  readonly table?: string | null;
  readonly constraint?: string | null;
}

/**
 * A row cannot be deleted because another row still references it. Also covers a foreign-key
 * violation on write (including a reference to another workspace's row), where the driver reports
 * the table and constraint instead of a domain id.
 */
export class ReferencedRowError extends RepositoryError {
  override readonly name = "ReferencedRowError";
  readonly code = "referenced-row";
  readonly entity: string | null;
  readonly id: string | null;
  readonly table: string | null;
  readonly constraint: string | null;

  constructor(details: ReferencedRowDetails = {}) {
    super("The row is referenced by other data and cannot be changed");
    this.entity = details.entity ?? null;
    this.id = details.id ?? null;
    this.table = details.table ?? null;
    this.constraint = details.constraint ?? null;
  }
}

export interface ConflictDetails {
  readonly table?: string | null;
  readonly constraint?: string | null;
  /** A serialization/deadlock failure: the operation can be retried in a new transaction. */
  readonly retryable?: boolean;
}

/** A unique constraint failed, or the transaction lost a serialization/deadlock race. */
export class ConflictError extends RepositoryError {
  override readonly name = "ConflictError";
  readonly code = "conflict";
  readonly table: string | null;
  readonly constraint: string | null;
  readonly retryable: boolean;

  constructor(details: ConflictDetails = {}) {
    super("The row conflicts with an existing row or a concurrent transaction");
    this.table = details.table ?? null;
    this.constraint = details.constraint ?? null;
    this.retryable = details.retryable ?? false;
  }
}

export interface ConstraintViolationDetails {
  readonly table?: string | null;
  readonly constraint?: string | null;
}

/** A `CHECK`, `NOT NULL` or other constraint rejected the row. */
export class ConstraintViolationError extends RepositoryError {
  override readonly name = "ConstraintViolationError";
  readonly code = "constraint-violation";
  readonly table: string | null;
  readonly constraint: string | null;

  constructor(details: ConstraintViolationDetails = {}) {
    super("The database rejected the row because a constraint failed");
    this.table = details.table ?? null;
    this.constraint = details.constraint ?? null;
  }
}

/** The context is missing a field, has an unknown role or carries malformed ids. */
export class InvalidWorkspaceContextError extends RepositoryError {
  override readonly name = "InvalidWorkspaceContextError";
  readonly code = "invalid-workspace-context";
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid workspace context: ${issues.join("; ")}`);
    this.issues = issues;
  }
}

/** The change would leave a workspace without an owner (removing or demoting its last owner). */
export class LastOwnerError extends RepositoryError {
  override readonly name = "LastOwnerError";
  readonly code = "last-owner";

  constructor() {
    super("A workspace must keep at least one owner");
  }
}

/** Why an invitation cannot be accepted. */
export type InvitationProblem = "unknown" | "expired" | "email-mismatch";

/**
 * An invitation token is unknown, already used or revoked (`unknown`), past its expiry, or was
 * issued to another email address. The message never contains the token or the addresses.
 */
export class InvalidInvitationError extends RepositoryError {
  override readonly name = "InvalidInvitationError";
  readonly code = "invalid-invitation";
  readonly problem: InvitationProblem;

  constructor(problem: InvitationProblem) {
    super(`The invitation cannot be accepted (${problem})`);
    this.problem = problem;
  }
}

/**
 * Translate a postgres.js error into a domain error. Returns null when the error is not a known
 * database failure, so the caller rethrows it unchanged.
 */
export function toRepositoryError(error: unknown): RepositoryError | null {
  if (!(error instanceof PostgresError)) return null;

  const table = error.table_name ?? null;
  const constraint = error.constraint_name ?? null;

  switch (error.code) {
    case "23505":
      return new ConflictError({ table, constraint });
    case "23503":
      return new ReferencedRowError({ table, constraint });
    case "23502":
    case "23514":
    case "22P02":
      return new ConstraintViolationError({ table, constraint });
    case "40001":
    case "40P01":
      return new ConflictError({ table, constraint, retryable: true });
    default:
      return null;
  }
}
