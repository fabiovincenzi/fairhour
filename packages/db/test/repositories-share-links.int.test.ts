import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import { NotFoundError } from "../src/repositories/errors.ts";
import {
  ShareLinksRepository,
  resolveShareLinkToken,
  type NewShareLink,
  type ReportShareParams,
  type ShareLink,
} from "../src/repositories/share-links.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { createMembership, createUser, createWorkspace } from "./repository-fixtures.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

const SECRET = "share-link-integration-secret-0123456789abcdef";
const EXPIRES_AT = "2030-01-01T00:00:00.000Z";
const AT = "2026-06-01T12:00:00.000Z";
const PARAMS: ReportShareParams = {
  from: "2026-03-01",
  to: "2026-03-31",
  timeZone: "Europe/Rome",
  groupBy: "day",
};

let database: TestDatabase;
let firstContext: WorkspaceContext;
let secondContext: WorkspaceContext;

function linksIn(ctx: WorkspaceContext): ShareLinksRepository {
  return forWorkspace(database.db, ctx).repository(ShareLinksRepository);
}

function linkInput(overrides: Partial<NewShareLink> = {}): NewShareLink {
  return {
    kind: "report",
    params: { ...PARAMS },
    expiresAt: EXPIRES_AT,
    ...overrides,
  };
}

beforeAll(async () => {
  database = await createTestDatabase();
  const userId = await createUser(database);
  const workspaceId = await createWorkspace(database, "share-links");
  const otherWorkspaceId = await createWorkspace(database, "share-links-other");
  firstContext = await createMembership(database, workspaceId, userId);
  secondContext = await createMembership(database, otherWorkspaceId, userId);
});

afterAll(async () => {
  await database.drop();
});

describeTenantIsolation<ShareLink>({
  name: "share links",
  setup: async () => {
    const foreign = await linksIn(secondContext).create(linkInput(), SECRET);
    const repository = linksIn(firstContext);
    return {
      foreignId: foreign.shareLink.id,
      get: (id) => repository.get(id),
      update: (id) => repository.revoke(id, AT),
      remove: (id) => repository.revoke(id, AT),
      readForeign: () => linksIn(secondContext).get(foreign.shareLink.id),
    };
  },
});

describe("ShareLinksRepository", () => {
  it("stores only the SHA-256 hash and returns the signed token once", async () => {
    const created = await linksIn(firstContext).create(
      linkInput({ expiresAt: "2031-02-03T04:05:06.789Z" }),
      SECRET,
    );

    const parts = created.token.split(".");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe(created.shareLink.id);
    expect(created.shareLink).toMatchObject({
      workspaceId: firstContext.workspaceId,
      createdBy: firstContext.userId,
      kind: "report",
      params: PARAMS,
      expiresAt: "2031-02-03T04:05:06.789Z",
      revokedAt: null,
      lastAccessedAt: null,
    });
    expect(created.shareLink).not.toHaveProperty("token");
    expect(created.shareLink).not.toHaveProperty("tokenHash");
    expect(await linksIn(firstContext).get(created.shareLink.id)).toEqual(created.shareLink);

    const rows = await database.sql<{ token_hash: string; expires_at: Date | string }[]>`
      select token_hash, expires_at from share_links where id = ${created.shareLink.id}
    `;
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row?.token_hash).toBe(createHash("sha256").update(created.token).digest("hex"));
    expect(row?.token_hash).not.toBe(created.token);
    expect(row?.token_hash).not.toContain(created.token);
    expect(new Date(row?.expires_at ?? "").toISOString()).toBe("2031-02-03T04:05:06.789Z");
  });

  it("lists links newest first, hides revoked by default and paginates with a cursor", async () => {
    const repository = linksIn(firstContext);
    const ids: string[] = [];
    for (const groupBy of ["day", "week", "month"] as const) {
      const created = await repository.create(
        linkInput({ params: { ...PARAMS, groupBy } }),
        SECRET,
      );
      ids.push(created.shareLink.id);
    }

    const firstPage = await repository.list({ limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();

    const secondPage = await repository.list({ limit: 2, cursor: firstPage.nextCursor ?? "" });
    const seen = new Set([...firstPage.items, ...secondPage.items].map((row) => row.id));
    expect(ids.every((id) => seen.has(id))).toBe(true);
    expect(
      secondPage.items.every((row) => !firstPage.items.some((first) => first.id === row.id)),
    ).toBe(true);

    const target = ids[0];
    if (target === undefined) throw new Error("missing created link");
    await repository.revoke(target, AT);
    expect((await repository.list({ limit: 200 })).items.map((row) => row.id)).not.toContain(
      target,
    );
    const withRevoked = await repository.list({ limit: 200, includeRevoked: true });
    const revoked = withRevoked.items.find((row) => row.id === target);
    expect(revoked?.revokedAt).toBe(AT);
  });

  it("resolves a valid token, records access and rejects tampered, expired or revoked tokens", async () => {
    const repository = linksIn(firstContext);
    const created = await repository.create(linkInput(), SECRET);

    const resolved = await resolveShareLinkToken(database.db, {
      token: created.token,
      secret: SECRET,
      at: AT,
    });
    expect(resolved).toMatchObject({
      id: created.shareLink.id,
      workspaceId: firstContext.workspaceId,
      lastAccessedAt: AT,
      revokedAt: null,
    });

    const tamperedToken = `${created.token.slice(0, -1)}${created.token.endsWith("A") ? "B" : "A"}`;
    expect(
      await resolveShareLinkToken(database.db, {
        token: tamperedToken,
        secret: SECRET,
        at: "2026-06-02T00:00:00.000Z",
      }),
    ).toBeNull();
    expect(
      await resolveShareLinkToken(database.db, {
        token: created.token,
        secret: `${SECRET}-wrong`,
        at: "2026-06-02T00:00:00.000Z",
      }),
    ).toBeNull();
    expect((await repository.get(created.shareLink.id))?.lastAccessedAt).toBe(AT);

    await repository.revoke(created.shareLink.id, "2026-06-03T00:00:00.000Z");
    expect(
      await resolveShareLinkToken(database.db, {
        token: created.token,
        secret: SECRET,
        at: "2026-06-03T00:00:01.000Z",
      }),
    ).toBeNull();
    expect((await repository.get(created.shareLink.id))?.lastAccessedAt).toBe(AT);

    const expired = await repository.create(
      linkInput({ expiresAt: "2026-05-01T00:00:00.000Z" }),
      SECRET,
    );
    expect(
      await resolveShareLinkToken(database.db, {
        token: expired.token,
        secret: SECRET,
        at: "2026-05-01T00:00:00.000Z",
      }),
    ).toBeNull();
    expect((await repository.get(expired.shareLink.id))?.lastAccessedAt).toBeNull();
    expect(
      await resolveShareLinkToken(database.db, {
        token: expired.token,
        secret: SECRET,
        at: "2026-04-30T23:59:59.999Z",
      }),
    ).not.toBeNull();
  });

  it("validates the report params and expiry before inserting", async () => {
    const repository = linksIn(firstContext);
    await expect(
      repository.create(linkInput({ params: { ...PARAMS, from: "2026-04-01" } }), SECRET),
    ).rejects.toThrow();
    await expect(
      repository.create(linkInput({ params: { ...PARAMS, timeZone: "Not/AZone" } }), SECRET),
    ).rejects.toThrow();
    await expect(
      repository.create(linkInput({ params: { ...PARAMS, extra: true } }), SECRET),
    ).rejects.toThrow();
    await expect(
      repository.create(linkInput({ expiresAt: "not-a-date" }), SECRET),
    ).rejects.toThrow();
    await expect(
      repository.create({ ...linkInput(), kind: "invoice" } as unknown as NewShareLink, SECRET),
    ).rejects.toThrow();
    await expect(
      repository.revoke("00000000-0000-4000-8000-000000000099", AT),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
