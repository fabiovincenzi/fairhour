import { describe, expect, it } from "vitest";
import { fakeDatabase } from "../../test/fake-database.ts";
import type { auditLog } from "../schema/audit.ts";
import { AuditRepository, auditEntryInputSchema, writeAudit } from "./audit.ts";
import { forWorkspace, type Queryable } from "./base.ts";
import type { WorkspaceContext } from "./context.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const membershipId = "00000000-0000-4000-8000-000000000002";
const entityId = "00000000-0000-4000-8000-000000000003";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId,
  role: "owner",
};

function auditRow(
  overrides: Partial<typeof auditLog.$inferSelect> = {},
): typeof auditLog.$inferSelect {
  return {
    id: 1n,
    workspaceId,
    actorUserId: "user-1",
    actorKind: "user",
    action: "client.updated",
    entityType: "client",
    entityId,
    diff: { before: { id: entityId }, after: { id: entityId }, changed: ["name"] },
    requestId: null,
    createdAt: new Date("2026-01-01T10:00:00Z"),
    ...overrides,
  };
}

function repository(...results: Parameters<typeof fakeDatabase>): AuditRepository {
  return forWorkspace(fakeDatabase(...results).db, context).repository(AuditRepository);
}

function cursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id }), "utf8").toString("base64url");
}

describe("writeAudit", () => {
  it("validates the entry and writes the actor from the workspace context", async () => {
    const inserts: unknown[] = [];
    const db = {
      insert: () => ({
        values: (value: unknown) => {
          inserts.push(value);
          return Promise.resolve();
        },
      }),
    } as unknown as Queryable;

    await writeAudit(db, context, {
      action: "time_entry.created",
      entityType: "time_entry",
      entityId,
      diff: { after: { id: entityId, tags: [], nested: { n: 1, ok: true, empty: null } } },
    });
    await writeAudit(db, context, {
      action: "invoice.issued",
      entityType: "invoice",
      entityId,
      diff: { after: { state: "issued" } },
      actorKind: "system",
      requestId: "req-1",
    });

    expect(inserts).toEqual([
      {
        workspaceId,
        actorUserId: "user-1",
        actorKind: "user",
        action: "time_entry.created",
        entityType: "time_entry",
        entityId,
        diff: {
          after: { id: entityId, tags: [], nested: { n: 1, ok: true, empty: null } },
        },
        requestId: null,
      },
      {
        workspaceId,
        actorUserId: null,
        actorKind: "system",
        action: "invoice.issued",
        entityType: "invoice",
        entityId,
        diff: { after: { state: "issued" } },
        requestId: "req-1",
      },
    ]);
  });

  it("rejects invalid actions, entities, ids and non-JSON diffs", () => {
    const valid = {
      action: "client.created",
      entityType: "client",
      entityId,
      diff: {},
    };
    expect(auditEntryInputSchema.safeParse(valid).success).toBe(true);
    expect(auditEntryInputSchema.safeParse({ ...valid, action: "created" }).success).toBe(false);
    expect(auditEntryInputSchema.safeParse({ ...valid, entityType: "Client" }).success).toBe(false);
    expect(auditEntryInputSchema.safeParse({ ...valid, entityId: "nope" }).success).toBe(false);
    expect(auditEntryInputSchema.safeParse({ ...valid, diff: [] }).success).toBe(false);
    expect(auditEntryInputSchema.safeParse({ ...valid, diff: { n: Number.NaN } }).success).toBe(
      false,
    );
    expect(auditEntryInputSchema.safeParse({ ...valid, diff: { n: 1n } }).success).toBe(false);
    expect(
      auditEntryInputSchema.safeParse({ ...valid, diff: { nested: [1, undefined] } }).success,
    ).toBe(false);
    expect(
      auditEntryInputSchema.safeParse({ ...valid, diff: { nested: { missing: undefined } } })
        .success,
    ).toBe(false);
    expect(
      auditEntryInputSchema.safeParse({ ...valid, diff: { list: [null, "ok", 2] } }).success,
    ).toBe(true);
  });
});

describe("AuditRepository.list", () => {
  it("maps rows and returns the last page without a cursor", async () => {
    const page = await repository([auditRow()]).list();
    expect(page.items).toEqual([
      {
        id: 1n,
        workspaceId,
        actorUserId: "user-1",
        actorKind: "user",
        action: "client.updated",
        entityType: "client",
        entityId,
        diff: { before: { id: entityId }, after: { id: entityId }, changed: ["name"] },
        requestId: null,
        createdAt: "2026-01-01T10:00:00.000Z",
      },
    ]);
    expect(page.nextCursor).toBeNull();
    expect(await repository([]).list({})).toEqual({ items: [], nextCursor: null });
  });

  it("filters by entity, actor, time range and paginates with a cursor", async () => {
    const first = auditRow({ id: 2n, createdAt: new Date("2026-01-02T10:00:00Z") });
    const second = auditRow({ id: 1n, createdAt: new Date("2026-01-01T10:00:00Z") });
    const page = await repository([first, second]).list({
      entityType: "client",
      entityId,
      actorUserId: "user-1",
      from: "2026-01-01T00:00:00Z",
      to: "2026-01-03T00:00:00Z",
      limit: 1,
      includeArchived: true,
    });
    expect(page.items.map((item) => item.id)).toEqual([2n]);
    expect(page.nextCursor).toBe(cursor("2026-01-02T10:00:00.000Z", "2"));

    const next = await repository([second]).list({ cursor: page.nextCursor ?? "", limit: 999 });
    expect(next.items.map((item) => item.id)).toEqual([1n]);
    expect(next.nextCursor).toBeNull();

    const clamped = await repository([]).list({ from: "2026-01-01T00:00:00Z" });
    expect(clamped.items).toEqual([]);
    const toOnly = await repository([]).list({ to: "2026-01-03T00:00:00Z" });
    expect(toOnly.items).toEqual([]);
  });

  it("rejects inverted ranges and malformed cursors", async () => {
    await expect(
      repository().list({ from: "2026-01-03T00:00:00Z", to: "2026-01-01T00:00:00Z" }),
    ).rejects.toThrow(/from must not be after to/);
    await expect(repository().list({ cursor: "not-json" })).rejects.toThrow();
    await expect(
      repository().list({ cursor: cursor("2026-01-01T00:00:00.000Z", "x") }),
    ).rejects.toThrow();
  });
});
