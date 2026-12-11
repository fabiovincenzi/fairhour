import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import { NotFoundError, ReferencedRowError } from "../src/repositories/errors.ts";
import {
  decryptWebhookSecret,
  WebhookDeliveryQueue,
  WebhooksRepository,
} from "../src/repositories/webhooks.ts";
import { createMembership, createUser, createWorkspace } from "./repository-fixtures.ts";

let database: TestDatabase;
let first: WorkspaceContext;
let second: WorkspaceContext;

function repository(context: WorkspaceContext): WebhooksRepository {
  return new WebhooksRepository(database.db, context);
}

beforeAll(async () => {
  database = await createTestDatabase();

  const workspaceA = await createWorkspace(database, "webhook-a");
  const workspaceB = await createWorkspace(database, "webhook-b");
  first = await createMembership(database, workspaceA, await createUser(database), "owner");
  second = await createMembership(database, workspaceB, await createUser(database), "owner");
});

afterAll(async () => {
  await database.drop();
});

describe("webhooks repository", () => {
  it("creates a webhook with an encrypted one-time secret", async () => {
    const created = await repository(first).create({
      name: "Accounting",
      url: "https://example.com/hooks/fairhour",
      events: ["time_entry.created", "invoice.computed"],
    });

    expect(created.secret).toMatch(/^whsec_/);
    expect(created.webhook).toMatchObject({
      workspaceId: first.workspaceId,
      name: "Accounting",
      url: "https://example.com/hooks/fairhour",
      events: ["time_entry.created", "invoice.computed"],
      active: true,
      archivedAt: null,
    });
    expect(created.webhook).not.toHaveProperty("secret");
    expect(created.webhook).not.toHaveProperty("secretCiphertext");

    const rows = await database.sql<{ secret_ciphertext: string }[]>`
      select secret_ciphertext from webhooks where id = ${created.webhook.id}
    `;
    const ciphertext = rows[0]?.secret_ciphertext;
    expect(ciphertext).toBeDefined();
    expect(ciphertext).not.toBe(created.secret);
    expect(ciphertext).not.toContain(created.secret);
    expect(ciphertext?.startsWith("v1.")).toBe(true);
    expect(decryptWebhookSecret(ciphertext ?? "")).toBe(created.secret);

    await expect(repository(first).getSigningSecret(created.webhook.id)).resolves.toBe(
      created.secret,
    );
    await expect(repository(first).get(created.webhook.id)).resolves.toMatchObject({
      id: created.webhook.id,
    });
    const listed = await repository(first).list();
    expect(listed.items.map((item) => item.id)).toContain(created.webhook.id);
  });

  it("updates, archives and rotates the secret", async () => {
    const repo = repository(first);
    const created = await repo.create({
      url: "https://example.com/hooks/rotate",
      events: ["time_entry.created"],
    });

    const updated = await repo.update(created.webhook.id, {
      name: "Nightly",
      events: ["time_entry.updated", "invoice.issued"],
      active: false,
    });
    expect(updated).toMatchObject({
      name: "Nightly",
      events: ["time_entry.updated", "invoice.issued"],
      active: false,
    });

    const rotated = await repo.rotateSecret(created.webhook.id);
    expect(rotated.secret).not.toBe(created.secret);
    await expect(repo.getSigningSecret(created.webhook.id)).resolves.toBe(rotated.secret);

    const archived = await repo.archive(created.webhook.id);
    expect(archived.archivedAt).not.toBeNull();
    expect(archived.archivedBy).toBe(first.userId);

    const visible = await repo.list();
    expect(visible.items.map((item) => item.id)).not.toContain(created.webhook.id);
    const all = await repo.list({ includeArchived: true });
    expect(all.items.map((item) => item.id)).toContain(created.webhook.id);
  });

  it("rejects invalid inputs before touching the database", async () => {
    const repo = repository(first);
    await expect(
      repo.create({ url: "http://example.com/hook", events: ["time_entry.created"] }),
    ).rejects.toBeDefined();
    await expect(
      repo.create({ url: "https://example.com/hook", events: [] }),
    ).rejects.toBeDefined();
    await expect(
      repo.create({
        url: "https://example.com/hook",
        events: ["time_entry.created", "time_entry.created"],
      }),
    ).rejects.toBeDefined();
  });

  it("keeps webhooks isolated per workspace", async () => {
    const created = await repository(first).create({
      url: "https://example.com/hooks/private",
      events: ["time_entry.created"],
    });

    const repo = repository(second);
    await expect(repo.get(created.webhook.id)).resolves.toBeNull();
    await expect(repo.getSigningSecret(created.webhook.id)).resolves.toBeNull();
    await expect(repo.update(created.webhook.id, { name: "Stolen" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(repo.archive(created.webhook.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(repo.rotateSecret(created.webhook.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(repo.listDeliveries(created.webhook.id)).resolves.toMatchObject({
      items: [],
      nextCursor: null,
    });
  });

  it("enqueues deliveries and records retries with backoff", async () => {
    const repo = repository(first);
    const webhook = await repo.create({
      name: "Deliveries",
      url: "https://example.com/hooks/deliveries",
      events: ["time_entry.created"],
    });

    const delivery = await repo.enqueueDelivery({
      webhookId: webhook.webhook.id,
      event: "time_entry.created",
      payload: { id: "entry-1", durationSeconds: "3600" },
    });
    expect(delivery).not.toBeNull();
    if (delivery === null) throw new Error("expected a delivery");
    expect(delivery).toMatchObject({
      workspaceId: first.workspaceId,
      webhookId: webhook.webhook.id,
      event: "time_entry.created",
      status: "pending",
      attempts: 0,
    });
    expect(delivery.nextAttemptAt).not.toBeNull();

    const delivering = await repo.markDelivery(delivery.id, {
      status: "delivering",
      at: "2026-01-01T00:00:00.000Z",
    });
    expect(delivering).toMatchObject({
      status: "delivering",
      attempts: 1,
      lastAttemptAt: "2026-01-01T00:00:00.000Z",
    });

    const retry = await repo.markDelivery(delivery.id, {
      status: "failed",
      at: "2026-01-01T00:00:01.000Z",
      responseStatus: 503,
      responseExcerpt: "unavailable",
      error: "The webhook endpoint answered with HTTP 503",
      nextAttemptAt: "2026-01-01T00:00:31.000Z",
    });
    expect(retry).toMatchObject({
      status: "pending",
      attempts: 1,
      responseStatus: 503,
      responseExcerpt: "unavailable",
      lastError: "The webhook endpoint answered with HTTP 503",
      nextAttemptAt: "2026-01-01T00:00:31.000Z",
    });

    const succeeded = await repo.markDelivery(delivery.id, {
      status: "succeeded",
      at: "2026-01-01T00:01:00.000Z",
      responseStatus: 204,
    });
    expect(succeeded).toMatchObject({
      status: "succeeded",
      attempts: 2,
      nextAttemptAt: null,
      deliveredAt: "2026-01-01T00:01:00.000Z",
    });

    await expect(repo.listDeliveries(webhook.webhook.id)).resolves.toMatchObject({
      items: [expect.objectContaining({ id: delivery.id, status: "succeeded" })],
    });
  });

  it("cannot enqueue a delivery for another workspace's webhook", async () => {
    const foreign = await repository(second).create({
      url: "https://example.com/hooks/foreign",
      events: ["time_entry.created"],
    });

    await expect(
      repository(first).enqueueDelivery({
        webhookId: foreign.webhook.id,
        event: "time_entry.created",
        payload: { id: "entry-1" },
      }),
    ).rejects.toBeInstanceOf(ReferencedRowError);
  });

  it("does not enqueue events for a paused webhook", async () => {
    const repo = repository(first);
    const webhook = await repo.create({
      name: "Paused",
      url: "https://example.com/hooks/paused",
      events: ["time_entry.created"],
      active: false,
    });

    await expect(
      repo.enqueueDelivery({
        webhookId: webhook.webhook.id,
        event: "time_entry.created",
        payload: { id: "entry-1" },
      }),
    ).resolves.toBeNull();
    await expect(repo.listDeliveries(webhook.webhook.id)).resolves.toMatchObject({
      items: [],
      nextCursor: null,
    });
  });

  it("lists only the active webhooks subscribed to an event", async () => {
    const repo = repository(second);
    const subscribed = await repo.create({
      name: "Subscribed",
      url: "https://example.com/hooks/subscribed",
      events: ["invoice.computed"],
    });
    const paused = await repo.create({
      name: "Paused subscriber",
      url: "https://example.com/hooks/paused-subscriber",
      events: ["invoice.computed"],
      active: false,
    });
    const other = await repo.create({
      name: "Other event",
      url: "https://example.com/hooks/other",
      events: ["invoice.issued"],
    });

    const ids = (await repo.listActiveForEvent("invoice.computed")).map((item) => item.id);
    expect(ids).toContain(subscribed.webhook.id);
    expect(ids).not.toContain(paused.webhook.id);
    expect(ids).not.toContain(other.webhook.id);
  });

  it("claims due deliveries for the worker and writes the outcome", async () => {
    const repo = repository(second);
    const webhook = await repo.create({
      name: "Worker",
      url: "https://example.com/hooks/worker",
      events: ["time_entry.created"],
    });
    const delivery = await repo.enqueueDelivery({
      webhookId: webhook.webhook.id,
      event: "time_entry.created",
      payload: { id: "entry-1" },
    });
    expect(delivery).not.toBeNull();
    if (delivery === null) throw new Error("expected a delivery");

    const now = new Date(Date.now() + 60_000);
    const pending = await repo.listPendingDeliveries(now);
    expect(pending.map((item) => item.delivery.id)).toContain(delivery.id);

    const queue = new WebhookDeliveryQueue(database.db);
    const claimed = await queue.claimDue(now, 10);
    const match = claimed.find((item) => item.delivery.id === delivery.id);
    expect(match).toMatchObject({
      delivery: { status: "delivering", id: delivery.id },
      webhook: { id: webhook.webhook.id, active: true, archivedAt: null },
    });

    await expect(queue.getSigningSecret(second.workspaceId, webhook.webhook.id)).resolves.toBe(
      webhook.secret,
    );

    await expect(
      queue.markDelivery(second.workspaceId, delivery.id, {
        status: "succeeded",
        at: "2026-01-01T00:01:00.000Z",
        responseStatus: 204,
      }),
    ).resolves.toMatchObject({
      status: "succeeded",
      responseStatus: 204,
      deliveredAt: "2026-01-01T00:01:00.000Z",
    });
  });

  it("reclaims a delivery stranded in delivering after a crashed worker", async () => {
    const repo = repository(first);
    const webhook = await repo.create({
      name: "Stranded",
      url: "https://example.com/hooks/stranded",
      events: ["time_entry.created"],
    });
    const delivery = await repo.enqueueDelivery({
      webhookId: webhook.webhook.id,
      event: "time_entry.created",
      payload: { id: "entry-1" },
    });
    if (delivery === null) throw new Error("expected a delivery");

    // A worker claims the row and crashes before writing any terminal or pending outcome.
    await repo.markDelivery(delivery.id, {
      status: "delivering",
      at: "2026-01-01T00:00:00.000Z",
    });

    const queue = new WebhookDeliveryQueue(database.db);
    const now = new Date("2026-01-01T00:05:00.000Z");
    const claimed = await queue.claimDue(now, 10);
    const reclaimed = claimed.find((item) => item.delivery.id === delivery.id);
    expect(reclaimed).toMatchObject({
      delivery: { status: "delivering", id: delivery.id },
      webhook: { id: webhook.webhook.id, active: true, archivedAt: null },
    });

    await queue.markDelivery(first.workspaceId, delivery.id, {
      status: "succeeded",
      at: "2026-01-01T00:06:00.000Z",
      responseStatus: 204,
    });
  });
});
