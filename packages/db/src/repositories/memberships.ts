import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { users } from "../schema/auth.ts";
import { memberships, workspaceInvitations } from "../schema/workspaces.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import {
  workspaceRoleSchema,
  type AuditFields,
  type Id,
  type IsoInstant,
  type UserId,
  type WorkspaceRole,
} from "./context.ts";
import { ConflictError, LastOwnerError, NotFoundError } from "./errors.ts";
import { guardQuery } from "./guard.ts";
import { hashInvitationToken, normalizeEmail } from "./workspaces.ts";

/** A member of the workspace, with the user's display data. */
export interface Member extends AuditFields {
  readonly id: Id;
  readonly userId: UserId;
  readonly role: WorkspaceRole;
  readonly name: string;
  readonly email: string;
}

/** A pending invitation; the token itself is never stored or returned after creation. */
export interface Invitation extends AuditFields {
  readonly id: Id;
  readonly email: string;
  readonly role: WorkspaceRole;
  readonly invitedBy: UserId | null;
  readonly expiresAt: IsoInstant;
}

/** What `invite` returns: the invitation and the one-time token to put in the email link. */
export interface CreatedInvitation {
  readonly invitation: Invitation;
  readonly token: string;
}

/** How long an invitation stays valid when no expiry is given: seven days. */
export const DEFAULT_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The longest expiry an invitation may have: thirty days. */
export const MAX_INVITATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const newInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: workspaceRoleSchema,
  /** Validity in milliseconds; defaults to {@link DEFAULT_INVITATION_TTL_MS}. */
  ttlMs: z.number().int().positive().max(MAX_INVITATION_TTL_MS).optional(),
});
export type NewInvitation = z.input<typeof newInvitationSchema>;

type InvitationRow = typeof workspaceInvitations.$inferSelect;

function toInvitation(row: InvitationRow): Invitation {
  return {
    id: row.id,
    email: row.email,
    role: workspaceRoleSchema.parse(row.role),
    invitedBy: row.invitedBy,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
  };
}

/**
 * Members and invitations of the current workspace. Who may call what is decided by the API's
 * permission matrix; this repository enforces the data invariants: a workspace always keeps at
 * least one owner, and an invitation is stored only as a hash of its token.
 */
export class MembershipsRepository extends WorkspaceRepository {
  /** Every member, oldest first. */
  async list(): Promise<readonly Member[]> {
    const rows = await this.db
      .select({ membership: memberships, name: users.name, email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.workspaceId, this.ctx.workspaceId))
      .orderBy(asc(memberships.createdAt), asc(memberships.id));

    return rows.map((row) => ({
      id: row.membership.id,
      userId: row.membership.userId,
      role: workspaceRoleSchema.parse(row.membership.role),
      name: row.name,
      email: row.email,
      createdAt: row.membership.createdAt.toISOString(),
      updatedAt: row.membership.updatedAt.toISOString(),
      createdBy: row.membership.createdBy,
      updatedBy: row.membership.updatedBy,
    }));
  }

  /** Change a member's role; demoting the last owner throws `LastOwnerError`. */
  async changeRole(membershipId: Id, role: WorkspaceRole): Promise<void> {
    const next = workspaceRoleSchema.parse(role);
    await guardQuery(() =>
      this.db.transaction(async (tx) => {
        const current = await this.#lockForOwnerChange(tx, membershipId, next);
        if (current === next) return;
        await tx
          .update(memberships)
          .set({ role: next, updatedBy: this.ctx.userId, updatedAt: new Date() })
          .where(this.tenantWhere(memberships, membershipId));
      }),
    );
  }

  /** Remove a member (or leave, for one's own membership); the last owner cannot be removed. */
  async remove(membershipId: Id): Promise<void> {
    await guardQuery(() =>
      this.db.transaction(async (tx) => {
        await this.#lockForOwnerChange(tx, membershipId, null);
        await tx.delete(memberships).where(this.tenantWhere(memberships, membershipId));
      }),
    );
  }

  /**
   * Lock the workspace's owners and the target row, then refuse a change that would leave no
   * owner. Locking every owner row serializes concurrent demotions of two different owners.
   * `nextRole` is null for a removal. Returns the target's current role.
   */
  async #lockForOwnerChange(
    tx: Queryable,
    membershipId: Id,
    nextRole: WorkspaceRole | null,
  ): Promise<WorkspaceRole> {
    const owners = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, this.ctx.workspaceId), eq(memberships.role, "owner")))
      // A fixed lock order keeps two concurrent owner changes from deadlocking.
      .orderBy(asc(memberships.id))
      .for("update");

    const [target] = await tx
      .select({ role: memberships.role })
      .from(memberships)
      .where(this.tenantWhere(memberships, membershipId))
      .for("update")
      .limit(1);
    if (target === undefined) throw new NotFoundError("membership", membershipId);

    const role = workspaceRoleSchema.parse(target.role);
    if (role === "owner" && nextRole !== "owner" && owners.length <= 1) {
      throw new LastOwnerError();
    }
    return role;
  }

  /**
   * Invite someone by email. A pending invitation to the same address is replaced (its old link
   * stops working). Inviting an existing member throws `ConflictError`. The returned token is
   * shown once, for the email link; only its SHA-256 hash is stored.
   */
  async invite(input: NewInvitation, now: Date = new Date()): Promise<CreatedInvitation> {
    const value = newInvitationSchema.parse(input);
    const email = normalizeEmail(value.email);
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + (value.ttlMs ?? DEFAULT_INVITATION_TTL_MS));

    return guardQuery(() =>
      this.db.transaction(async (tx) => {
        const [member] = await tx
          .select({ id: memberships.id })
          .from(memberships)
          .innerJoin(users, eq(users.id, memberships.userId))
          .where(
            and(
              eq(memberships.workspaceId, this.ctx.workspaceId),
              sql`lower(${users.email}) = ${email}`,
            ),
          )
          .limit(1);
        if (member !== undefined) {
          throw new ConflictError({ table: "memberships", constraint: "already-member" });
        }

        await tx
          .update(workspaceInvitations)
          .set({ revokedAt: now, updatedAt: now, updatedBy: this.ctx.userId })
          .where(
            and(
              eq(workspaceInvitations.workspaceId, this.ctx.workspaceId),
              eq(workspaceInvitations.email, email),
              isNull(workspaceInvitations.acceptedAt),
              isNull(workspaceInvitations.revokedAt),
            ),
          );

        const [row] = await tx
          .insert(workspaceInvitations)
          .values({
            workspaceId: this.ctx.workspaceId,
            email,
            role: value.role,
            tokenHash: hashInvitationToken(token),
            invitedBy: this.ctx.userId,
            expiresAt,
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .returning();
        if (row === undefined) throw new Error("Invitation insert returned no row");
        return { invitation: toInvitation(row), token };
      }),
    );
  }

  /** Pending invitations: not accepted, not revoked and not expired at `now`. */
  async listInvitations(now: Date = new Date()): Promise<readonly Invitation[]> {
    const rows = await this.db
      .select()
      .from(workspaceInvitations)
      .where(
        and(
          eq(workspaceInvitations.workspaceId, this.ctx.workspaceId),
          isNull(workspaceInvitations.acceptedAt),
          isNull(workspaceInvitations.revokedAt),
          gt(workspaceInvitations.expiresAt, now),
        ),
      )
      .orderBy(asc(workspaceInvitations.createdAt), asc(workspaceInvitations.id));
    return rows.map(toInvitation);
  }

  /** Revoke a pending invitation so its link stops working. */
  async revokeInvitation(invitationId: Id, now: Date = new Date()): Promise<void> {
    const [row] = await guardQuery(() =>
      this.db
        .update(workspaceInvitations)
        .set({ revokedAt: now, updatedAt: now, updatedBy: this.ctx.userId })
        .where(
          and(
            this.tenantWhere(workspaceInvitations, invitationId),
            isNull(workspaceInvitations.acceptedAt),
            isNull(workspaceInvitations.revokedAt),
          ),
        )
        .returning({ id: workspaceInvitations.id }),
    );
    this.requireRow(row, "invitation", invitationId);
  }
}
