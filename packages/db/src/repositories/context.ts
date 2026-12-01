import { z } from "zod";
import { InvalidWorkspaceContextError } from "./errors.ts";

/** A tenant row id (UUID in the database). */
export type Id = string;
/** A Better Auth user id (text, not necessarily a UUID). */
export type UserId = string;
/** A UTC ISO 8601 instant, e.g. `"2026-03-02T08:00:00Z"`. */
export type IsoInstant = string;
/** A calendar date as `YYYY-MM-DD`. */
export type LocalDate = string;
/** A JSON object read from a `jsonb` column. */
export type JsonObject = Readonly<Record<string, unknown>>;

/** The roles a membership can have; the database `CHECK` enforces the same set. */
export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

export const workspaceRoleSchema = z.enum(["owner", "admin", "member", "viewer"]);

/**
 * The identity a repository acts for. Repositories are created with a context and may only read
 * and write rows of its workspace, so a `workspaceId` is never a method argument.
 */
export const workspaceContextSchema = z.object({
  workspaceId: z.uuid(),
  userId: z.string().min(1),
  membershipId: z.uuid(),
  role: workspaceRoleSchema,
});

export type WorkspaceContext = z.infer<typeof workspaceContextSchema>;

/**
 * Validate an untrusted context (for example one built from a session) before a repository is
 * created. The error lists the offending paths and messages, never their values.
 */
export function assertWorkspaceContext(input: unknown): WorkspaceContext {
  const result = workspaceContextSchema.safeParse(input);
  if (!result.success) {
    throw new InvalidWorkspaceContextError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    );
  }
  return result.data;
}

/** One page of a repository listing; `nextCursor` is null on the last page. */
export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

/** Options shared by every listing. Repositories clamp `limit` to 1..200, defaulting to 50. */
export interface ListOptions {
  readonly limit?: number;
  readonly cursor?: string;
  readonly includeArchived?: boolean;
}

export interface AuditFields {
  readonly createdAt: IsoInstant;
  readonly updatedAt: IsoInstant;
  readonly createdBy: UserId | null;
  readonly updatedBy: UserId | null;
}

export interface ArchiveFields {
  readonly archivedAt: IsoInstant | null;
  readonly archivedBy: UserId | null;
}

export interface SoftDeleteFields {
  readonly deletedAt: IsoInstant | null;
  readonly deletedBy: UserId | null;
}

/** The insert shape of a domain type without the columns a repository owns. */
export type New<T> = Omit<
  T,
  | "id"
  | "workspaceId"
  | "createdAt"
  | "updatedAt"
  | "createdBy"
  | "updatedBy"
  | "archivedAt"
  | "archivedBy"
  | "deletedAt"
  | "deletedBy"
>;

export type Patch<T> = Partial<New<T>>;
