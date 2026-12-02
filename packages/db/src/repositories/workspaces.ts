import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { memberships, workspaceInvitations, workspaces } from "../schema/workspaces.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import {
  workspaceRoleSchema,
  type ArchiveFields,
  type AuditFields,
  type Id,
  type UserId,
  type WorkspaceContext,
  type WorkspaceRole,
} from "./context.ts";
import { InvalidInvitationError } from "./errors.ts";
import { guardQuery } from "./guard.ts";

/** A workspace and its defaults. */
export interface Workspace extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly name: string;
  readonly slug: string;
  readonly defaultCurrency: string;
  readonly defaultTimeZone: string;
  readonly defaultLocale: "en" | "it";
}

/** A workspace the user belongs to, with their role in it. */
export interface WorkspaceMembershipSummary {
  readonly workspace: Workspace;
  readonly membershipId: Id;
  readonly role: WorkspaceRole;
}

const localeSchema = z.enum(["en", "it"]);
const slugSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Expected lowercase letters, digits and single hyphens");

export const newWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: slugSchema.optional(),
  defaultCurrency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  defaultTimeZone: z.string().min(1).optional(),
  defaultLocale: localeSchema.optional(),
});
export type NewWorkspace = z.input<typeof newWorkspaceSchema>;

export const workspacePatchSchema = newWorkspaceSchema.omit({ slug: true }).partial();
export type WorkspacePatch = z.input<typeof workspacePatchSchema>;

type WorkspaceRow = typeof workspaces.$inferSelect;

function toWorkspace(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    defaultCurrency: row.defaultCurrency,
    defaultTimeZone: row.defaultTimeZone,
    defaultLocale: localeSchema.parse(row.defaultLocale),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    archivedBy: row.archivedBy,
  };
}

/** Turn a name into a slug base (`"Studio Rossi"` → `"studio-rossi"`); falls back to `workspace`. */
export function slugify(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return base === "" ? "workspace" : base;
}

function uniqueSlug(name: string): string {
  return `${slugify(name)}-${randomBytes(4).toString("hex")}`;
}

/** SHA-256 hex of an invitation token; only the hash is stored. */
export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Emails are compared case-insensitively and without surrounding whitespace. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface AcceptInvitationInput {
  /** The token from the invitation link. */
  readonly token: string;
  /** The signed-in user accepting it. */
  readonly userId: UserId;
  /** The signed-in user's email; it must match the invited address. */
  readonly email: string;
  readonly now?: Date;
}

/**
 * Workspace lookups that start from a user instead of a workspace: which workspaces a user
 * belongs to, creating a workspace with its first owner, and accepting an invitation. Every query
 * is keyed by the user id, so a user can only reach workspaces they are a member of (or are
 * invited to, through the token). Anything inside a workspace goes through `forWorkspace`.
 */
export class WorkspaceDirectory {
  readonly #db: Queryable;

  constructor(db: Queryable) {
    this.#db = db;
  }

  /** The user's workspaces (archived ones excluded), oldest membership first. */
  async listForUser(userId: UserId): Promise<readonly WorkspaceMembershipSummary[]> {
    const rows = await this.#db
      .select({ workspace: workspaces, membershipId: memberships.id, role: memberships.role })
      .from(memberships)
      .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
      .where(and(eq(memberships.userId, userId), isNull(workspaces.archivedAt)))
      .orderBy(asc(memberships.createdAt), asc(memberships.id));

    return rows.map((row) => ({
      workspace: toWorkspace(row.workspace),
      membershipId: row.membershipId,
      role: workspaceRoleSchema.parse(row.role),
    }));
  }

  /** The user's context in one workspace, or null when they are not a member (or it is archived). */
  async contextFor(userId: UserId, workspaceId: Id): Promise<WorkspaceContext | null> {
    if (!z.uuid().safeParse(workspaceId).success) return null;
    const [row] = await this.#db
      .select({ membershipId: memberships.id, role: memberships.role })
      .from(memberships)
      .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
      .where(
        and(
          eq(memberships.userId, userId),
          eq(memberships.workspaceId, workspaceId),
          isNull(workspaces.archivedAt),
        ),
      )
      .limit(1);
    if (row === undefined) return null;
    return {
      workspaceId,
      userId,
      membershipId: row.membershipId,
      role: workspaceRoleSchema.parse(row.role),
    };
  }

  /**
   * The workspace a request acts in: the preferred one when the user is a member of it, otherwise
   * their oldest membership; null when they belong to no workspace.
   */
  async resolveContext(
    userId: UserId,
    preferredWorkspaceId: Id | null = null,
  ): Promise<WorkspaceContext | null> {
    if (preferredWorkspaceId !== null) {
      const preferred = await this.contextFor(userId, preferredWorkspaceId);
      if (preferred !== null) return preferred;
    }
    const [first] = await this.listForUser(userId);
    if (first === undefined) return null;
    return {
      workspaceId: first.workspace.id,
      userId,
      membershipId: first.membershipId,
      role: first.role,
    };
  }

  /** Create a workspace with `ownerId` as its first owner, in one transaction. */
  async createWorkspace(input: NewWorkspace, ownerId: UserId): Promise<WorkspaceMembershipSummary> {
    const value = newWorkspaceSchema.parse(input);
    return guardQuery(() =>
      this.#db.transaction(async (tx) => createWithOwner(tx, value, ownerId)),
    );
  }

  /**
   * The workspace a user lands in after signing in: their oldest one, or a new personal workspace
   * named after them when they have none. A per-user advisory lock makes two concurrent first
   * sign-ins create a single workspace.
   */
  async ensurePersonalWorkspace(user: {
    readonly id: UserId;
    readonly name: string;
  }): Promise<WorkspaceMembershipSummary> {
    return guardQuery(() =>
      this.#db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`workspace:${user.id}`}))`);
        const [existing] = await new WorkspaceDirectory(tx).listForUser(user.id);
        if (existing !== undefined) return existing;
        const name = user.name.trim() === "" ? "Personal" : user.name.trim().slice(0, 120);
        return createWithOwner(tx, newWorkspaceSchema.parse({ name }), user.id);
      }),
    );
  }

  /**
   * Accept an invitation for the signed-in user. The token must be pending (not accepted, not
   * revoked), unexpired and issued to the user's email. A user who is already a member keeps their
   * role; the invitation is consumed either way.
   */
  async acceptInvitation(input: AcceptInvitationInput): Promise<WorkspaceContext> {
    const now = input.now ?? new Date();
    const tokenHash = hashInvitationToken(input.token);

    return guardQuery(() =>
      this.#db.transaction(async (tx) => {
        const [invitation] = await tx
          .select()
          .from(workspaceInvitations)
          .where(
            and(
              eq(workspaceInvitations.tokenHash, tokenHash),
              isNull(workspaceInvitations.acceptedAt),
              isNull(workspaceInvitations.revokedAt),
            ),
          )
          .for("update")
          .limit(1);

        if (invitation === undefined) throw new InvalidInvitationError("unknown");
        if (invitation.expiresAt.getTime() <= now.getTime()) {
          throw new InvalidInvitationError("expired");
        }
        if (normalizeEmail(invitation.email) !== normalizeEmail(input.email)) {
          throw new InvalidInvitationError("email-mismatch");
        }

        const [existing] = await tx
          .select({ id: memberships.id, role: memberships.role })
          .from(memberships)
          .where(
            and(
              eq(memberships.workspaceId, invitation.workspaceId),
              eq(memberships.userId, input.userId),
            ),
          )
          .limit(1);

        let membershipId: Id;
        let role: WorkspaceRole;
        if (existing === undefined) {
          const [inserted] = await tx
            .insert(memberships)
            .values({
              workspaceId: invitation.workspaceId,
              userId: input.userId,
              role: invitation.role,
              createdBy: input.userId,
              updatedBy: input.userId,
            })
            .returning({ id: memberships.id });
          if (inserted === undefined) throw new Error("Membership insert returned no row");
          membershipId = inserted.id;
          role = workspaceRoleSchema.parse(invitation.role);
        } else {
          membershipId = existing.id;
          role = workspaceRoleSchema.parse(existing.role);
        }

        await tx
          .update(workspaceInvitations)
          .set({ acceptedAt: now, updatedAt: now, updatedBy: input.userId })
          .where(eq(workspaceInvitations.id, invitation.id));

        return { workspaceId: invitation.workspaceId, userId: input.userId, membershipId, role };
      }),
    );
  }
}

async function createWithOwner(
  tx: Queryable,
  value: z.output<typeof newWorkspaceSchema>,
  ownerId: UserId,
): Promise<WorkspaceMembershipSummary> {
  const [workspace] = await tx
    .insert(workspaces)
    .values({
      name: value.name,
      slug: value.slug ?? uniqueSlug(value.name),
      ...(value.defaultCurrency !== undefined ? { defaultCurrency: value.defaultCurrency } : {}),
      ...(value.defaultTimeZone !== undefined ? { defaultTimeZone: value.defaultTimeZone } : {}),
      ...(value.defaultLocale !== undefined ? { defaultLocale: value.defaultLocale } : {}),
      createdBy: ownerId,
      updatedBy: ownerId,
    })
    .returning();
  if (workspace === undefined) throw new Error("Workspace insert returned no row");

  const [membership] = await tx
    .insert(memberships)
    .values({
      workspaceId: workspace.id,
      userId: ownerId,
      role: "owner",
      createdBy: ownerId,
      updatedBy: ownerId,
    })
    .returning({ id: memberships.id });
  if (membership === undefined) throw new Error("Membership insert returned no row");

  return { workspace: toWorkspace(workspace), membershipId: membership.id, role: "owner" };
}

/** The current workspace's own row: read it and change its name and defaults. */
export class WorkspaceSettingsRepository extends WorkspaceRepository {
  async get(): Promise<Workspace> {
    const [row] = await this.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, this.ctx.workspaceId))
      .limit(1);
    return toWorkspace(this.requireRow(row, "workspace", this.ctx.workspaceId));
  }

  async update(patch: WorkspacePatch): Promise<Workspace> {
    const value = workspacePatchSchema.parse(patch);
    const [row] = await guardQuery(() =>
      this.db
        .update(workspaces)
        .set({
          ...(value.name !== undefined ? { name: value.name } : {}),
          ...(value.defaultCurrency !== undefined
            ? { defaultCurrency: value.defaultCurrency }
            : {}),
          ...(value.defaultTimeZone !== undefined
            ? { defaultTimeZone: value.defaultTimeZone }
            : {}),
          ...(value.defaultLocale !== undefined ? { defaultLocale: value.defaultLocale } : {}),
          updatedBy: this.ctx.userId,
          updatedAt: new Date(),
        })
        .where(eq(workspaces.id, this.ctx.workspaceId))
        .returning(),
    );
    return toWorkspace(this.requireRow(row, "workspace", this.ctx.workspaceId));
  }
}
