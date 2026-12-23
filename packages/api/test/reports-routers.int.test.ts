import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Context, WorkspaceRole } from "../src/context.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";

const logger = createLogger({ level: "silent" });

let database: TestDatabase;

interface IdRow {
  id: string;
}

interface Account {
  readonly userId: string;
  readonly workspaceId: string;
  readonly context: Context;
}

interface Fixtures {
  readonly clientEurId: string;
  readonly projectEurId: string;
  readonly taskEurId: string;
  readonly clientUsdId: string;
  readonly projectUsdId: string;
  readonly tagId: string;
}

let ownerA: Account;
let viewerA: Account;
let ownerB: Account;
let fixturesA: Fixtures;
let fixturesB: Fixtures;

async function createUser(label: string, timeZone: string): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email, time_zone)
    values (${id}, ${`${label} User`}, ${`${id}@example.com`}, ${timeZone})
  `;
  return id;
}

async function createWorkspace(label: string): Promise<string> {
  const slug = `${label}-${randomUUID().slice(0, 8)}`.toLowerCase();
  const [row] = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (row === undefined) throw new Error("workspace insert returned no row");
  return row.id;
}

async function createMembership(
  workspaceId: string,
  userId: string,
  role: WorkspaceRole,
): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role})
    returning id
  `;
  if (row === undefined) throw new Error("membership insert returned no row");
  return row.id;
}

async function createAccount(
  workspaceId: string,
  role: WorkspaceRole,
  label: string,
  timeZone = "Europe/Rome",
): Promise<Account> {
  const userId = await createUser(label, timeZone);
  const membershipId = await createMembership(workspaceId, userId, role);
  return {
    userId,
    workspaceId,
    context: {
      session: {
        id: `session-${membershipId}`,
        userId,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      },
      workspace: { id: workspaceId, membershipId, role },
      logger,
      db: database.db,
    },
  };
}

async function createClient(workspaceId: string, currency: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${workspaceId}, ${`Client ${currency} ${randomUUID()}`}, 'IT', ${currency})
    returning id
  `;
  if (row === undefined) throw new Error("client insert returned no row");
  return row.id;
}

async function createProject(workspaceId: string, clientId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into projects (workspace_id, client_id, name, currency)
    values (${workspaceId}, ${clientId}, ${`Project ${randomUUID()}`}, 'EUR')
    returning id
  `;
  if (row === undefined) throw new Error("project insert returned no row");
  return row.id;
}

async function createTask(workspaceId: string, projectId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into tasks (workspace_id, project_id, name)
    values (${workspaceId}, ${projectId}, ${`Task ${randomUUID()}`})
    returning id
  `;
  if (row === undefined) throw new Error("task insert returned no row");
  return row.id;
}

async function createTag(workspaceId: string, name: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into tags (workspace_id, name) values (${workspaceId}, ${name}) returning id
  `;
  if (row === undefined) throw new Error("tag insert returned no row");
  return row.id;
}

async function createFixtures(workspaceId: string, tagName: string): Promise<Fixtures> {
  const clientEurId = await createClient(workspaceId, "EUR");
  const projectEurId = await createProject(workspaceId, clientEurId);
  const taskEurId = await createTask(workspaceId, projectEurId);
  const clientUsdId = await createClient(workspaceId, "USD");
  const projectUsdId = await createProject(workspaceId, clientUsdId);
  const tagId = await createTag(workspaceId, tagName);
  return { clientEurId, projectEurId, taskEurId, clientUsdId, projectUsdId, tagId };
}

function callerFor(account: Account) {
  return createCaller(account.context);
}

beforeAll(async () => {
  database = await createTestDatabase();
  const workspaceA = await createWorkspace("reports-a");
  const workspaceB = await createWorkspace("reports-b");
  ownerA = await createAccount(workspaceA, "owner", "owner-a");
  viewerA = await createAccount(workspaceA, "viewer", "viewer-a");
  ownerB = await createAccount(workspaceB, "owner", "owner-b", "Europe/Rome");
  fixturesA = await createFixtures(workspaceA, "alpha");
  fixturesB = await createFixtures(workspaceB, "beta");

  const callerA = callerFor(ownerA);
  await callerA.rates.set({ scope: "workspace", unit: "hour", amount: "50", currency: "EUR" });
  await callerA.rates.set({
    scope: "project",
    projectId: fixturesA.projectEurId,
    unit: "hour",
    amount: "80",
    currency: "EUR",
  });
  await callerA.rates.set({
    scope: "client",
    clientId: fixturesA.clientUsdId,
    unit: "hour",
    amount: "100",
    currency: "USD",
  });
  await callerA.entries.create({
    projectId: fixturesA.projectEurId,
    taskId: null,
    description: "Across DST",
    startedAt: "2026-03-28T22:30:00Z",
    endedAt: "2026-03-29T01:30:00Z",
    billable: true,
    source: "web",
    tagIds: [fixturesA.tagId],
  });
  await callerA.entries.create({
    projectId: fixturesA.projectUsdId,
    taskId: null,
    description: "Dollar work",
    startedAt: "2026-03-30T09:00:00Z",
    endedAt: "2026-03-30T10:00:00Z",
    billable: true,
    source: "web",
    tagIds: [],
  });
  await callerA.budgets.upsert({
    projectId: fixturesA.projectEurId,
    kind: "hours",
    seconds: "7200",
  });

  const callerB = callerFor(ownerB);
  await callerB.rates.set({ scope: "workspace", unit: "hour", amount: "70", currency: "GBP" });
  await callerB.entries.create({
    projectId: fixturesB.projectEurId,
    taskId: null,
    description: "Foreign work",
    startedAt: "2026-03-29T10:00:00Z",
    endedAt: "2026-03-29T15:00:00Z",
    billable: true,
    source: "web",
    tagIds: [fixturesB.tagId],
  });
  await callerB.budgets.upsert({
    projectId: fixturesB.projectEurId,
    kind: "hours",
    seconds: "3600",
  });
});

afterAll(async () => {
  await database.drop();
});

const range = { from: "2026-03-28", to: "2026-03-30" } as const;

describe("reports router", () => {
  it("returns DST-split days and exact amounts per currency in the user's time zone", async () => {
    const caller = callerFor(ownerA);
    const days = await caller.reports.byDay(range);
    expect(days).toEqual([
      {
        key: "2026-03-28",
        label: null,
        seconds: "1800",
        billableSeconds: "1800",
        amounts: [{ amount: "40.00", currency: "EUR" }],
      },
      {
        key: "2026-03-29",
        label: null,
        seconds: "9000",
        billableSeconds: "9000",
        amounts: [{ amount: "200.00", currency: "EUR" }],
      },
      {
        key: "2026-03-30",
        label: null,
        seconds: "3600",
        billableSeconds: "3600",
        amounts: [{ amount: "100.00", currency: "USD" }],
      },
    ]);
  });

  it("exposes every grouping and the generic query with filters", async () => {
    const caller = callerFor(ownerA);
    const byWeek = await caller.reports.byWeek(range);
    expect(byWeek.map((row) => row.key)).toEqual(["2026-W13", "2026-W14"]);
    const byMonth = await caller.reports.byMonth(range);
    expect(byMonth.map((row) => row.key)).toEqual(["2026-03"]);

    const clients = await caller.reports.byClient(range);
    expect(clients.map((row) => row.key).sort()).toEqual(
      [fixturesA.clientEurId, fixturesA.clientUsdId].sort(),
    );
    const projects = await caller.reports.byProject(range);
    expect(projects.map((row) => row.key).sort()).toEqual(
      [fixturesA.projectEurId, fixturesA.projectUsdId].sort(),
    );
    const tasks = await caller.reports.byTask(range);
    expect(tasks.map((row) => row.key)).toEqual(["unassigned"]);
    const tags = await caller.reports.byTag(range);
    expect(tags.map((row) => row.key).sort()).toEqual(["unassigned", fixturesA.tagId].sort());
    const members = await caller.reports.byMember(range);
    expect(members.map((row) => row.key)).toEqual([ownerA.userId]);

    const queried = await caller.reports.query({ ...range, groupBy: "project" });
    expect(queried).toEqual(projects);

    const filtered = await caller.reports.query({
      ...range,
      groupBy: "project",
      projectId: fixturesA.projectUsdId,
      tagIds: [],
      billable: true,
      userId: ownerA.userId,
    });
    expect(filtered.map((row) => row.key)).toEqual([fixturesA.projectUsdId]);
  });

  it("computes the effective rate and budget burn per workspace currency", async () => {
    const caller = callerFor(ownerA);
    const rates = await caller.reports.effectiveRate(range);
    expect(rates).toEqual([
      {
        currency: "EUR",
        seconds: "10800",
        amount: { amount: "240.00", currency: "EUR" },
        rate: { amount: "80.00", currency: "EUR" },
      },
      {
        currency: "USD",
        seconds: "3600",
        amount: { amount: "100.00", currency: "USD" },
        rate: { amount: "100.00", currency: "USD" },
      },
    ]);

    const burns = await caller.reports.budgetBurn(range);
    expect(burns).toHaveLength(1);
    expect(burns[0]).toMatchObject({
      projectId: fixturesA.projectEurId,
      kind: "hours",
      budgetSeconds: "7200",
      consumedSeconds: "10800",
      remainingSeconds: "-3600",
      ratio: "1.5000",
      crossed: ["0.8000", "1.0000"],
    });
    expect(burns[0]?.status).toEqual({
      kind: "hours",
      budget: "7200",
      consumed: "10800",
      remaining: "-3600",
      ratio: "1.5000",
      crossed: ["0.8000", "1.0000"],
    });
  });

  it("lets viewers read reports and requires a session", async () => {
    await expect(callerFor(viewerA).reports.byDay(range)).resolves.toHaveLength(3);

    const anonymous = createCaller({
      session: null,
      workspace: null,
      logger,
      db: database.db,
    });
    await expect(anonymous.reports.byDay(range)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("rejects invalid ranges", async () => {
    await expect(
      callerFor(ownerA).reports.query({
        from: "2026-04-01",
        to: "2026-03-01",
        groupBy: "day",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("isolates reports, effective rates and budget burn by workspace", async () => {
    const callerA = callerFor(ownerA);
    const days = await callerA.reports.byDay(range);
    expect(days.some((row) => row.amounts.some((amount) => amount.currency === "GBP"))).toBe(false);

    const rates = await callerA.reports.effectiveRate(range);
    expect(rates.map((row) => row.currency)).toEqual(["EUR", "USD"]);

    const burns = await callerA.reports.budgetBurn(range);
    expect(burns.map((burn) => burn.projectId)).toEqual([fixturesA.projectEurId]);

    expect(
      await callerA.reports.query({
        ...range,
        groupBy: "project",
        projectId: fixturesB.projectEurId,
      }),
    ).toEqual([]);
    expect(await callerA.reports.byClient({ ...range, clientId: fixturesB.clientEurId })).toEqual(
      [],
    );
    expect(await callerA.reports.byTask({ ...range, taskId: fixturesB.taskEurId })).toEqual([]);
    expect(await callerA.reports.byTag({ ...range, tagIds: [fixturesB.tagId] })).toEqual([]);
    expect(await callerA.reports.byMember({ ...range, userId: ownerB.userId })).toEqual([]);
    expect(
      await callerA.reports.effectiveRate({ ...range, projectId: fixturesB.projectEurId }),
    ).toEqual([]);
    expect(
      await callerA.reports.budgetBurn({ ...range, projectId: fixturesB.projectEurId }),
    ).toEqual([]);
  });
});
