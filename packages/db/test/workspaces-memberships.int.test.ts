import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import {
  ConflictError,
  InvalidInvitationError,
  LastOwnerError,
  NotFoundError,
} from "../src/repositories/errors.ts";
import { MembershipsRepository } from "../src/repositories/memberships.ts";
import {
  hashInvitationToken,
  slugify,
  WorkspaceDirectory,
  WorkspaceSettingsRepository,
} from "../src/repositories/workspaces.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { createUser } from "./repository-fixtures.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

let database: TestDatabase;
let directory: WorkspaceDirectory;

beforeAll(async () => {
  database = await createTestDatabase();
  directory = new WorkspaceDirectory(database.db);
});

afterAll(async () => {
  await database.drop();
});

async function emailOf(userId: string): Promise<string> {
  const rows = await database.sql<
    { email: string }[]
  >`select email from users where id = ${userId}`;
  const row = rows[0];
  if (row === undefined) throw new Error("user not found");
  return row.email;
}

function contextOf(
  summary: {
    workspace: { id: string };
    membershipId: string;
    role: WorkspaceContext["role"];
  },
  userId: string,
): WorkspaceContext {
  return {
    workspaceId: summary.workspace.id,
    userId,
    membershipId: summary.membershipId,
    role: summary.role,
  };
}

function members(ctx: WorkspaceContext): MembershipsRepository {
  return forWorkspace(database.db, ctx).repository(MembershipsRepository);
}

/** A workspace owned by a new user, plus a second user invited and accepted with `role`. */
async function workspaceWithMember(role: WorkspaceContext["role"]) {
  const ownerId = await createUser(database);
  const created = await directory.createWorkspace({ name: "Studio" }, ownerId);
  const owner = contextOf(created, ownerId);
  const memberId = await createUser(database);
  const { token } = await members(owner).invite({ email: await emailOf(memberId), role });
  const member = await directory.acceptInvitation({
    token,
    userId: memberId,
    email: await emailOf(memberId),
  });
  return { owner, member };
}

describe("WorkspaceDirectory", () => {
  it("creates a workspace with its first owner and lists it for that user only", async () => {
    const ownerId = await createUser(database);
    const strangerId = await createUser(database);
    const created = await directory.createWorkspace(
      { name: "Studio Rossì", defaultCurrency: "CHF", defaultLocale: "it" },
      ownerId,
    );

    expect(created.role).toBe("owner");
    expect(created.workspace).toMatchObject({
      name: "Studio Rossì",
      defaultCurrency: "CHF",
      defaultLocale: "it",
      createdBy: ownerId,
    });
    expect(created.workspace.slug).toMatch(/^studio-rossi-[0-9a-f]{8}$/);
    await expect(directory.listForUser(ownerId)).resolves.toEqual([created]);
    await expect(directory.listForUser(strangerId)).resolves.toEqual([]);
  });

  it("rejects an invalid workspace before touching the database", async () => {
    const ownerId = await createUser(database);
    await expect(directory.createWorkspace({ name: "  " }, ownerId)).rejects.toThrow();
    await expect(
      directory.createWorkspace({ name: "x", slug: "Bad Slug" }, ownerId),
    ).rejects.toThrow();
  });

  it("maps a duplicate slug to ConflictError", async () => {
    const ownerId = await createUser(database);
    await directory.createWorkspace({ name: "a", slug: "taken-slug" }, ownerId);
    await expect(
      directory.createWorkspace({ name: "b", slug: "taken-slug" }, ownerId),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("resolves the preferred workspace only for members, else the oldest one", async () => {
    const userId = await createUser(database);
    const first = await directory.createWorkspace({ name: "First" }, userId);
    const second = await directory.createWorkspace({ name: "Second" }, userId);
    const foreign = await directory.createWorkspace(
      { name: "Foreign" },
      await createUser(database),
    );

    await expect(directory.resolveContext(userId)).resolves.toEqual(contextOf(first, userId));
    await expect(directory.resolveContext(userId, second.workspace.id)).resolves.toEqual(
      contextOf(second, userId),
    );
    await expect(directory.resolveContext(userId, foreign.workspace.id)).resolves.toEqual(
      contextOf(first, userId),
    );
    await expect(directory.resolveContext(userId, "not-a-uuid")).resolves.toEqual(
      contextOf(first, userId),
    );
    await expect(directory.contextFor(userId, foreign.workspace.id)).resolves.toBeNull();
    await expect(directory.resolveContext(await createUser(database))).resolves.toBeNull();
  });

  it("hides archived workspaces", async () => {
    const userId = await createUser(database);
    const archived = await directory.createWorkspace({ name: "Old" }, userId);
    await database.sql`update workspaces set archived_at = now() where id = ${archived.workspace.id}`;

    await expect(directory.listForUser(userId)).resolves.toEqual([]);
    await expect(directory.contextFor(userId, archived.workspace.id)).resolves.toBeNull();
  });

  it("creates one personal workspace, even for concurrent first sign-ins", async () => {
    const userId = await createUser(database);
    const results = await Promise.all([
      directory.ensurePersonalWorkspace({ id: userId, name: "Ada Lovelace" }),
      directory.ensurePersonalWorkspace({ id: userId, name: "Ada Lovelace" }),
      directory.ensurePersonalWorkspace({ id: userId, name: "Ada Lovelace" }),
    ]);

    const ids = new Set(results.map((result) => result.workspace.id));
    expect(ids.size).toBe(1);
    expect(results[0].workspace.name).toBe("Ada Lovelace");
    expect(results[0].role).toBe("owner");
    await expect(directory.listForUser(userId)).resolves.toHaveLength(1);
  });

  it("names a personal workspace for a user without a name", async () => {
    const userId = await createUser(database);
    const created = await directory.ensurePersonalWorkspace({ id: userId, name: " " });
    expect(created.workspace.name).toBe("Personal");
  });
});

describe("WorkspaceSettingsRepository", () => {
  it("reads and updates only the context's workspace", async () => {
    const ownerId = await createUser(database);
    const created = await directory.createWorkspace({ name: "Before" }, ownerId);
    const other = await directory.createWorkspace({ name: "Untouched" }, ownerId);
    const settings = forWorkspace(database.db, contextOf(created, ownerId)).repository(
      WorkspaceSettingsRepository,
    );

    const updated = await settings.update({ name: "After", defaultTimeZone: "Europe/Rome" });
    expect(updated).toMatchObject({ name: "After", defaultTimeZone: "Europe/Rome" });
    await expect(settings.get()).resolves.toEqual(updated);
    const [untouched] = await directory
      .listForUser(ownerId)
      .then((list) => list.filter((item) => item.workspace.id === other.workspace.id));
    expect(untouched?.workspace.name).toBe("Untouched");
  });

  it("rejects an invalid currency before it reaches the database", async () => {
    const ownerId = await createUser(database);
    const created = await directory.createWorkspace({ name: "Locale" }, ownerId);
    const settings = forWorkspace(database.db, contextOf(created, ownerId)).repository(
      WorkspaceSettingsRepository,
    );
    await expect(settings.update({ defaultCurrency: "eur" })).rejects.toThrow();
  });
});

describe("MembershipsRepository: roles and the last owner", () => {
  it("lists members with their user data", async () => {
    const { owner, member } = await workspaceWithMember("member");
    const list = await members(owner).list();
    expect(list.map((item) => [item.userId, item.role])).toEqual([
      [owner.userId, "owner"],
      [member.userId, "member"],
    ]);
    expect(list[1]?.email).toBe(await emailOf(member.userId));
  });

  it("changes a role and refuses to demote or remove the last owner", async () => {
    const { owner, member } = await workspaceWithMember("admin");
    const repository = members(owner);

    await expect(repository.changeRole(owner.membershipId, "admin")).rejects.toBeInstanceOf(
      LastOwnerError,
    );
    await expect(repository.remove(owner.membershipId)).rejects.toBeInstanceOf(LastOwnerError);
    await repository.changeRole(owner.membershipId, "owner");

    await repository.changeRole(member.membershipId, "owner");
    await repository.changeRole(owner.membershipId, "viewer");
    const roles = (await repository.list()).map((item) => item.role);
    expect(roles).toEqual(["viewer", "owner"]);

    await repository.remove(owner.membershipId);
    await expect(repository.list()).resolves.toHaveLength(1);
  });

  it("keeps an owner when two owners are demoted concurrently", async () => {
    const { owner, member } = await workspaceWithMember("owner");
    const results = await Promise.allSettled([
      members(owner).changeRole(owner.membershipId, "member"),
      members(owner).changeRole(member.membershipId, "member"),
    ]);

    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const owners = (await members(owner).list()).filter((item) => item.role === "owner");
    expect(owners).toHaveLength(1);
  });

  it("throws NotFoundError for an unknown membership", async () => {
    const { owner } = await workspaceWithMember("member");
    const unknown = "00000000-0000-4000-8000-000000000000";
    await expect(members(owner).changeRole(unknown, "admin")).rejects.toBeInstanceOf(NotFoundError);
    await expect(members(owner).remove(unknown)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("MembershipsRepository: invitations", () => {
  it("stores only the token hash and expires after seven days by default", async () => {
    const { owner } = await workspaceWithMember("member");
    const now = new Date("2026-12-02T10:00:00.000Z");
    const { invitation, token } = await members(owner).invite(
      { email: "  New.Person@Example.com ", role: "viewer" },
      now,
    );

    expect(invitation).toMatchObject({
      email: "new.person@example.com",
      role: "viewer",
      invitedBy: owner.userId,
      expiresAt: "2026-12-09T10:00:00.000Z",
    });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = await database.sql<{ token_hash: string }[]>`
      select token_hash from workspace_invitations where id = ${invitation.id}
    `;
    expect(rows[0]?.token_hash).toBe(hashInvitationToken(token));
    await expect(members(owner).listInvitations(now)).resolves.toEqual([invitation]);
    await expect(
      members(owner).listInvitations(new Date("2026-12-09T10:00:00.000Z")),
    ).resolves.toEqual([]);
  });

  it("rejects an invalid email or an expiry beyond thirty days", async () => {
    const { owner } = await workspaceWithMember("member");
    await expect(members(owner).invite({ email: "nope", role: "member" })).rejects.toThrow();
    await expect(
      members(owner).invite({ email: "a@example.com", role: "member", ttlMs: 31 * 86_400_000 }),
    ).rejects.toThrow();
  });

  it("replaces a pending invitation to the same address", async () => {
    const { owner } = await workspaceWithMember("member");
    const first = await members(owner).invite({ email: "again@example.com", role: "member" });
    const second = await members(owner).invite({ email: "AGAIN@example.com", role: "admin" });
    const userId = await createUser(database);
    await database.sql`update users set email = 'again@example.com' where id = ${userId}`;

    await expect(
      directory.acceptInvitation({ token: first.token, userId, email: "again@example.com" }),
    ).rejects.toMatchObject({ problem: "unknown" });
    await expect(
      directory.acceptInvitation({ token: second.token, userId, email: "Again@Example.com" }),
    ).resolves.toMatchObject({ workspaceId: owner.workspaceId, role: "admin" });
  });

  it("refuses to invite an existing member", async () => {
    const { owner, member } = await workspaceWithMember("member");
    const email = (await emailOf(member.userId)).toUpperCase();
    await expect(members(owner).invite({ email, role: "admin" })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("rejects expired, revoked, reused and mismatched invitations", async () => {
    const { owner } = await workspaceWithMember("member");
    const userId = await createUser(database);
    const email = await emailOf(userId);
    const now = new Date("2026-12-02T10:00:00.000Z");

    const expiring = await members(owner).invite({ email, role: "member", ttlMs: 60_000 }, now);
    await expect(
      directory.acceptInvitation({
        token: expiring.token,
        userId,
        email,
        now: new Date("2026-12-02T10:01:00.000Z"),
      }),
    ).rejects.toMatchObject({ problem: "expired" });

    const revoked = await members(owner).invite({ email, role: "member" });
    await members(owner).revokeInvitation(revoked.invitation.id);
    await expect(
      directory.acceptInvitation({ token: revoked.token, userId, email }),
    ).rejects.toMatchObject({ problem: "unknown" });
    await expect(members(owner).revokeInvitation(revoked.invitation.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const valid = await members(owner).invite({ email, role: "member" });
    await expect(
      directory.acceptInvitation({ token: valid.token, userId, email: "someone@else.example" }),
    ).rejects.toMatchObject({ problem: "email-mismatch" });
    await directory.acceptInvitation({ token: valid.token, userId, email });
    await expect(
      directory.acceptInvitation({ token: valid.token, userId, email }),
    ).rejects.toBeInstanceOf(InvalidInvitationError);
    await expect(
      directory.acceptInvitation({ token: "made-up", userId, email }),
    ).rejects.toMatchObject({ problem: "unknown" });
  });

  it("keeps an existing member's role when they accept another invitation", async () => {
    const { owner, member } = await workspaceWithMember("admin");
    const email = await emailOf(member.userId);
    await database.sql`
      insert into workspace_invitations (workspace_id, email, role, token_hash, expires_at)
      values (${owner.workspaceId}, ${email}, 'viewer', ${hashInvitationToken("direct")},
              now() + interval '1 day')
    `;
    await expect(
      directory.acceptInvitation({ token: "direct", userId: member.userId, email }),
    ).resolves.toEqual(member);
  });
});

describeTenantIsolation({
  name: "memberships",
  setup: async () => {
    const mine = await workspaceWithMember("member");
    const theirs = await workspaceWithMember("member");
    const repository = members(mine.owner);
    return {
      foreignId: theirs.member.membershipId,
      get: async (id) => (await repository.list()).find((item) => item.id === id) ?? null,
      update: (id) => repository.changeRole(id, "admin"),
      remove: (id) => repository.remove(id),
      readForeign: async () =>
        (await members(theirs.owner).list()).find(
          (item) => item.id === theirs.member.membershipId && item.role === "member",
        ) ?? null,
    };
  },
});

describeTenantIsolation({
  name: "workspace invitations",
  setup: async () => {
    const mine = await workspaceWithMember("member");
    const theirs = await workspaceWithMember("member");
    const foreign = await members(theirs.owner).invite({ email: "x@example.com", role: "member" });
    const repository = members(mine.owner);
    return {
      foreignId: foreign.invitation.id,
      get: async (id) =>
        (await repository.listInvitations()).find((item) => item.id === id) ?? null,
      update: (id) => repository.revokeInvitation(id),
      remove: (id) => repository.revokeInvitation(id),
      readForeign: async () =>
        (await members(theirs.owner).listInvitations()).find(
          (item) => item.id === foreign.invitation.id,
        ) ?? null,
    };
  },
});

describe("slugify", () => {
  it.each([
    ["Studio Rossi", "studio-rossi"],
    ["  Ça va? ", "ca-va"],
    ["***", "workspace"],
    ["a".repeat(80), "a".repeat(50)],
  ])("%s → %s", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });
});
