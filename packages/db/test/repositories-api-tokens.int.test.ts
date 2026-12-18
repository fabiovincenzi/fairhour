import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ApiTokensRepository,
  type ApiToken,
  type NewApiToken,
} from "../src/repositories/api-tokens.ts";
import { forWorkspace } from "../src/repositories/base.ts";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import { NotFoundError } from "../src/repositories/errors.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { createMembership, createUser, createWorkspace } from "./repository-fixtures.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

const AT = "2026-06-01T12:00:00.000Z";

let database: TestDatabase;
let firstContext: WorkspaceContext;
let secondContext: WorkspaceContext;
let otherUserContext: WorkspaceContext;

function tokensIn(ctx: WorkspaceContext): ApiTokensRepository {
  return forWorkspace(database.db, ctx).repository(ApiTokensRepository);
}

function tokenInput(overrides: Partial<NewApiToken> = {}): NewApiToken {
  return {
    name: "Deploy bot",
    scopes: ["read", "write"],
    expiresAt: null,
    ...overrides,
  };
}

async function findInRepository(
  repository: ApiTokensRepository,
  id: string,
): Promise<ApiToken | null> {
  const page = await repository.list({ includeRevoked: true, limit: 200 });
  return page.items.find((row) => row.id === id) ?? null;
}

beforeAll(async () => {
  database = await createTestDatabase();
  const userId = await createUser(database);
  const otherUserId = await createUser(database);
  const workspaceId = await createWorkspace(database, "api-tokens");
  const otherWorkspaceId = await createWorkspace(database, "api-tokens-other");

  firstContext = await createMembership(database, workspaceId, userId);
  secondContext = await createMembership(database, otherWorkspaceId, userId);
  otherUserContext = await createMembership(database, workspaceId, otherUserId, "member");
});

afterAll(async () => {
  await database.drop();
});

describeTenantIsolation<ApiToken>({
  name: "API tokens",
  setup: async () => {
    const secondRepository = tokensIn(secondContext);
    const foreign = await secondRepository.create(tokenInput());
    const firstRepository = tokensIn(firstContext);

    return {
      foreignId: foreign.apiToken.id,
      get: (id) => findInRepository(firstRepository, id),
      update: (id) => firstRepository.revoke(id, AT),
      remove: (id) => firstRepository.revoke(id, AT),
      readForeign: () => findInRepository(secondRepository, foreign.apiToken.id),
    };
  },
});

describe("ApiTokensRepository", () => {
  it("stores only the SHA-256 hash and returns the plain token once", async () => {
    const created = await tokensIn(firstContext).create(
      tokenInput({ name: "CI token", expiresAt: "2027-01-01T00:00:00.000Z" }),
    );

    expect(created.token).toMatch(/^fh_[0-9a-f]{8}_[A-Za-z0-9_-]+$/);
    expect(created.apiToken.tokenPrefix).toMatch(/^fh_[0-9a-f]{8}$/);
    expect(created.token.startsWith(`${created.apiToken.tokenPrefix}_`)).toBe(true);

    const rows = await database.sql<
      { token_hash: string; token_prefix: string; scopes: string[] }[]
    >`select token_hash, token_prefix, scopes from api_tokens where id = ${created.apiToken.id}`;
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row?.token_hash).toBe(createHash("sha256").update(created.token).digest("hex"));
    expect(row?.token_hash).not.toBe(created.token);
    expect(row?.token_prefix).toBe(created.apiToken.tokenPrefix);
    expect(row?.scopes).toEqual(["read", "write"]);

    expect(created.apiToken).toMatchObject({
      workspaceId: firstContext.workspaceId,
      userId: firstContext.userId,
      name: "CI token",
      scopes: ["read", "write"],
      expiresAt: "2027-01-01T00:00:00.000Z",
      lastUsedAt: null,
      revokedAt: null,
    });
    expect(created.apiToken).not.toHaveProperty("tokenHash");
  });

  it("accepts a single scope and no expiry", async () => {
    const created = await tokensIn(firstContext).create(
      tokenInput({ name: "Read only", scopes: ["write"] }),
    );

    expect(created.apiToken.scopes).toEqual(["write"]);
    expect(created.apiToken.expiresAt).toBeNull();
  });

  it("rejects an empty or duplicated scope list", async () => {
    const repository = tokensIn(firstContext);
    await expect(repository.create(tokenInput({ scopes: [] }))).rejects.toThrow();
    await expect(repository.create(tokenInput({ scopes: ["read", "read"] }))).rejects.toThrow();
  });

  it("authenticates a valid token in the same workspace and records its use", async () => {
    const repository = tokensIn(firstContext);
    const created = await repository.create(tokenInput({ name: "Authenticated" }));

    const authenticated = await repository.authenticate(created.token, AT);
    expect(authenticated).toMatchObject({ id: created.apiToken.id, lastUsedAt: AT });

    const [row] = await database.sql<{ last_used_at: Date | string | null }[]>`
      select last_used_at from api_tokens where id = ${created.apiToken.id}
    `;
    const lastUsedAt = row?.last_used_at;
    expect(
      lastUsedAt === null || lastUsedAt === undefined ? null : new Date(lastUsedAt).toISOString(),
    ).toBe(AT);

    expect(await repository.authenticate("fh_00000000_not-a-token", AT)).toBeNull();
    expect(await tokensIn(secondContext).authenticate(created.token, AT)).toBeNull();
  });

  it("refuses revoked and expired tokens without marking them used", async () => {
    const repository = tokensIn(firstContext);
    const revoked = await repository.create(tokenInput({ name: "Revoked" }));
    await repository.revoke(revoked.apiToken.id, AT);

    expect(await repository.authenticate(revoked.token, "2026-07-01T00:00:00.000Z")).toBeNull();

    const [revokedRow] = await database.sql<{ last_used_at: Date | string | null }[]>`
      select last_used_at from api_tokens where id = ${revoked.apiToken.id}
    `;
    expect(revokedRow?.last_used_at).toBeNull();

    const expired = await repository.create(
      tokenInput({ name: "Expired", expiresAt: "2026-01-01T00:00:00.000Z" }),
    );
    expect(await repository.authenticate(expired.token, AT)).toBeNull();
  });

  it("hides revoked tokens from the default listing and keeps them on request", async () => {
    const repository = tokensIn(firstContext);
    const created = await repository.create(tokenInput({ name: "Visible once" }));

    expect((await repository.list()).items.map((row) => row.id)).toContain(created.apiToken.id);

    await repository.revoke(created.apiToken.id, AT);
    expect((await repository.list()).items.map((row) => row.id)).not.toContain(created.apiToken.id);
    expect((await repository.list({ includeRevoked: true })).items.map((row) => row.id)).toContain(
      created.apiToken.id,
    );
  });

  it("lists and revokes only the signed-in user's tokens", async () => {
    const owner = tokensIn(firstContext);
    const created = await owner.create(tokenInput({ name: "Private token" }));

    const otherUser = tokensIn(otherUserContext);
    expect(
      (await otherUser.list({ includeRevoked: true })).items.map((row) => row.id),
    ).not.toContain(created.apiToken.id);
    await expect(otherUser.revoke(created.apiToken.id, AT)).rejects.toBeInstanceOf(NotFoundError);
    expect(await findInRepository(owner, created.apiToken.id)).not.toBeNull();
  });

  it("paginates tokens with an opaque cursor", async () => {
    const repository = tokensIn(firstContext);
    for (const name of ["page-a", "page-b", "page-c"]) {
      await repository.create(tokenInput({ name }));
    }

    const firstPage = await repository.list({ limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();

    const secondPage = await repository.list({
      limit: 2,
      cursor: firstPage.nextCursor ?? "",
    });
    expect(secondPage.items.length).toBeGreaterThan(0);
    const firstIds = new Set(firstPage.items.map((row) => row.id));
    expect(secondPage.items.every((row) => !firstIds.has(row.id))).toBe(true);
  });
});
