import { isoWeekKey } from "@fairhour/core";
import { decimal, money } from "@fairhour/money";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import { BudgetsRepository } from "../src/repositories/budgets.ts";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import { RatesRepository } from "../src/repositories/rates.ts";
import { ReportsRepository } from "../src/repositories/reports.ts";
import { TimeEntriesRepository } from "../src/repositories/time-entries.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import {
  createClient,
  createMembership,
  createProject,
  createTask,
  createUser,
  createWorkspace,
} from "./repository-fixtures.ts";

let database: TestDatabase;
let context: WorkspaceContext;
let otherContext: WorkspaceContext;
let ownerId: string;
let memberId: string;
let clientEurId: string;
let projectEurId: string;
let taskEurId: string;
let clientUsdId: string;
let projectUsdId: string;
let tagAId: string;
let tagBId: string;

async function createTag(workspaceId: string, name: string): Promise<string> {
  const [row] = await database.sql<{ id: string }[]>`
    insert into tags (workspace_id, name) values (${workspaceId}, ${name}) returning id
  `;
  if (row === undefined) throw new Error("tag insert returned no row");
  return row.id;
}

async function createCurrencyClient(workspaceId: string, currency: string): Promise<string> {
  const [row] = await database.sql<{ id: string }[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${workspaceId}, ${`Client ${currency} ${Math.random()}`}, 'IT', ${currency})
    returning id
  `;
  if (row === undefined) throw new Error("client insert returned no row");
  return row.id;
}

function reports(workspace: WorkspaceContext = context): ReportsRepository {
  return forWorkspace(database.db, workspace).repository(ReportsRepository);
}

beforeAll(async () => {
  database = await createTestDatabase();
  const workspaceId = await createWorkspace(database, "reports");
  const otherWorkspaceId = await createWorkspace(database, "reports-other");
  ownerId = await createUser(database);
  memberId = await createUser(database);
  context = await createMembership(database, workspaceId, ownerId);
  await createMembership(database, workspaceId, memberId, "member");
  otherContext = await createMembership(database, otherWorkspaceId, ownerId);

  clientEurId = await createClient(database, workspaceId);
  projectEurId = await createProject(database, workspaceId, clientEurId);
  taskEurId = await createTask(database, workspaceId, projectEurId);
  clientUsdId = await createCurrencyClient(workspaceId, "USD");
  projectUsdId = await createProject(database, workspaceId, clientUsdId);
  tagAId = await createTag(workspaceId, "alpha");
  tagBId = await createTag(workspaceId, "beta");

  const rates = forWorkspace(database.db, context).repository(RatesRepository);
  await rates.set({
    scope: "workspace",
    unit: "hour",
    amount: decimal("50"),
    currency: "EUR",
  });
  await rates.set({
    scope: "project",
    projectId: projectEurId,
    unit: "hour",
    amount: decimal("80"),
    currency: "EUR",
  });
  await rates.set({
    scope: "task",
    taskId: taskEurId,
    unit: "hour",
    amount: decimal("90"),
    currency: "EUR",
  });
  await rates.set({
    scope: "client",
    clientId: clientUsdId,
    unit: "hour",
    amount: decimal("100"),
    currency: "USD",
  });

  const entries = forWorkspace(database.db, context).repository(TimeEntriesRepository);
  await entries.create({
    userId: ownerId,
    projectId: projectEurId,
    taskId: null,
    description: "Across DST midnight",
    startedAt: "2026-03-28T22:30:00Z",
    endedAt: "2026-03-29T01:30:00Z",
    durationSeconds: 0n,
    billable: true,
    source: "web",
    tagIds: [tagAId],
  });
  await entries.create({
    userId: memberId,
    projectId: projectEurId,
    taskId: null,
    description: "Full spring-forward day",
    startedAt: "2026-03-28T23:00:00Z",
    endedAt: "2026-03-29T22:00:00Z",
    durationSeconds: 0n,
    billable: false,
    source: "web",
    tagIds: [tagBId],
  });
  await entries.create({
    userId: ownerId,
    projectId: projectUsdId,
    taskId: null,
    description: "Dollar work",
    startedAt: "2026-03-30T09:00:00Z",
    endedAt: "2026-03-30T11:00:00Z",
    durationSeconds: 0n,
    billable: true,
    source: "web",
    tagIds: [tagAId],
  });
  await entries.create({
    userId: ownerId,
    projectId: projectEurId,
    taskId: taskEurId,
    description: "Task rate",
    startedAt: "2026-03-30T12:00:00Z",
    endedAt: "2026-03-30T13:30:00Z",
    durationSeconds: 0n,
    billable: true,
    source: "web",
    tagIds: [tagBId],
  });
  await entries.create({
    userId: memberId,
    projectId: null,
    taskId: null,
    description: "Workspace rate",
    startedAt: "2026-03-31T08:00:00Z",
    endedAt: "2026-03-31T09:00:00Z",
    durationSeconds: 0n,
    billable: true,
    source: "web",
    tagIds: [tagAId],
  });

  const otherClient = await createClient(database, otherWorkspaceId);
  const otherProject = await createProject(database, otherWorkspaceId, otherClient);
  const otherEntries = forWorkspace(database.db, otherContext).repository(TimeEntriesRepository);
  await otherEntries.create({
    userId: ownerId,
    projectId: otherProject,
    taskId: null,
    description: "Foreign entry",
    startedAt: "2026-03-29T10:00:00Z",
    endedAt: "2026-03-29T11:00:00Z",
    durationSeconds: 0n,
    billable: true,
    source: "web",
  });
});

afterAll(async () => {
  await database.drop();
});

const range = {
  from: "2026-03-28",
  to: "2026-03-31",
  timeZone: "Europe/Rome",
} as const;

describe("reports repository aggregates", () => {
  it("groups hours and exact amounts per local day across a DST change and currencies", async () => {
    const rows = await reports().byDay(range);
    expect(
      rows.map((row) => ({
        key: row.key,
        seconds: row.seconds,
        billable: row.billableSeconds,
        amounts: row.amounts.map((amount) => ({
          amount: amount.amount.toString(),
          currency: amount.currency,
        })),
      })),
    ).toEqual([
      {
        key: "2026-03-28",
        seconds: 1800n,
        billable: 1800n,
        amounts: [{ amount: "4000", currency: "EUR" }],
      },
      {
        key: "2026-03-29",
        seconds: 91_800n,
        billable: 9000n,
        amounts: [{ amount: "20000", currency: "EUR" }],
      },
      {
        key: "2026-03-30",
        seconds: 12_600n,
        billable: 12_600n,
        amounts: [
          { amount: "13500", currency: "EUR" },
          { amount: "20000", currency: "USD" },
        ],
      },
      {
        key: "2026-03-31",
        seconds: 3600n,
        billable: 3600n,
        amounts: [{ amount: "5000", currency: "EUR" }],
      },
    ]);
  });

  it("groups by ISO week and month in the requested time zone", async () => {
    const weeks = await reports().byWeek(range);
    expect(weeks.map((row) => row.key)).toEqual(["2026-W13", "2026-W14"]);
    expect(weeks[0]?.seconds).toBe(1800n + 91_800n);
    expect(weeks[0]?.key).toBe(isoWeekKey("2026-03-28"));
    expect(weeks[1]?.seconds).toBe(12_600n + 3600n);

    const months = await reports().byMonth(range);
    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ key: "2026-03", seconds: 109_800n });
  });

  it("groups by client, project, task, tag and member with labels", async () => {
    const clients = await reports().byClient(range);
    const byClient = new Map(clients.map((row) => [row.key, row]));
    expect(byClient.get(clientEurId)?.seconds).toBe(99_000n);
    expect(byClient.get(clientEurId)?.billableSeconds).toBe(16_200n);
    expect(byClient.get(clientEurId)?.label).toMatch(/^Client /);
    expect(byClient.get(clientEurId)?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [37_500n, "EUR"],
    ]);
    expect(byClient.get(clientUsdId)?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [20_000n, "USD"],
    ]);
    expect(byClient.get("unassigned")?.seconds).toBe(3600n);
    expect(byClient.get("unassigned")?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [5000n, "EUR"],
    ]);

    const projects = await reports().byProject(range);
    const byProject = new Map(projects.map((row) => [row.key, row]));
    expect(byProject.get(projectEurId)?.seconds).toBe(99_000n);
    expect(byProject.get(projectUsdId)?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [20_000n, "USD"],
    ]);
    expect(byProject.get("unassigned")?.seconds).toBe(3600n);

    const tasks = await reports().byTask(range);
    const byTask = new Map(tasks.map((row) => [row.key, row]));
    expect(byTask.get(taskEurId)).toMatchObject({ seconds: 5400n, billableSeconds: 5400n });
    expect(byTask.get(taskEurId)?.label).toMatch(/^Task /);
    expect(byTask.get(taskEurId)?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [13_500n, "EUR"],
    ]);
    expect(byTask.get("unassigned")?.seconds).toBe(104_400n);

    const tags = await reports().byTag(range);
    const byTag = new Map(tags.map((row) => [row.key, row]));
    expect(byTag.get(tagAId)?.seconds).toBe(21_600n);
    expect(byTag.get(tagAId)?.label).toBe("alpha");
    expect(byTag.get(tagAId)?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [29_000n, "EUR"],
      [20_000n, "USD"],
    ]);
    expect(byTag.get(tagBId)?.seconds).toBe(88_200n);
    expect(byTag.get(tagBId)?.billableSeconds).toBe(5400n);

    const members = await reports().byMember(range);
    const byMember = new Map(members.map((row) => [row.key, row]));
    expect(byMember.get(ownerId)?.seconds).toBe(23_400n);
    expect(byMember.get(ownerId)?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [37_500n, "EUR"],
      [20_000n, "USD"],
    ]);
    expect(byMember.get(memberId)?.seconds).toBe(86_400n);
    expect(byMember.get(memberId)?.billableSeconds).toBe(3600n);
    expect(byMember.get(memberId)?.amounts.map((a) => [a.amount, a.currency])).toEqual([
      [5000n, "EUR"],
    ]);
    expect(byMember.get(memberId)?.label).toMatch(/^Repository Test User/);
  });

  it("applies client, project, task, tag, member and billable filters", async () => {
    const byProject = await reports().byProject({ ...range, projectId: projectUsdId });
    expect(byProject.map((row) => row.key)).toEqual([projectUsdId]);
    expect(byProject[0]?.seconds).toBe(7200n);

    const byTask = await reports().byTask({ ...range, taskId: taskEurId });
    expect(byTask.map((row) => row.key)).toEqual([taskEurId]);

    const byClient = await reports().byClient({ ...range, clientId: clientUsdId });
    expect(byClient.map((row) => row.key)).toEqual([clientUsdId]);

    const byMember = await reports().byMember({ ...range, userId: memberId });
    expect(byMember.map((row) => row.key)).toEqual([memberId]);
    expect(byMember[0]?.seconds).toBe(86_400n);

    const tagged = await reports().byDay({ ...range, tagIds: [tagAId, tagBId] });
    expect(tagged).toEqual([]);
    const withTag = await reports().byTag({ ...range, tagIds: [tagAId] });
    expect(withTag.map((row) => row.key)).toEqual([tagAId]);

    const nonBillable = await reports().byDay({ ...range, billable: false });
    expect(nonBillable).toHaveLength(1);
    expect(nonBillable[0]).toMatchObject({
      key: "2026-03-29",
      seconds: 82_800n,
      billableSeconds: 0n,
      amounts: [],
    });

    const report = await reports().report({ ...range, groupBy: "day", projectId: projectEurId });
    expect(report.reduce((sum, row) => sum + row.seconds, 0n)).toBe(99_000n);
  });

  it("isolates entries of another workspace", async () => {
    const rows = await reports(undefined).byDay({ ...range, from: "2026-03-29", to: "2026-03-29" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.seconds).toBe(91_800n);
  });

  it("rejects invalid filters and time zones", async () => {
    await expect(
      reports().byDay({ ...range, from: "2026-04-01", to: "2026-03-01" }),
    ).rejects.toThrow(/from must not be after to/);
    await expect(reports().byDay({ ...range, timeZone: "Not/AZone" })).rejects.toThrow(
      /time zone|Time zone|Invalid/i,
    );
    await expect(reports().byDay({ ...range, clientId: "not-a-uuid" })).rejects.toThrow();
  });

  it("computes the effective hourly rate per currency without converting", async () => {
    const rates = await reports().effectiveRate(range);
    expect(
      rates.map((row) => ({
        currency: row.currency,
        seconds: row.seconds,
        amount: row.amount.amount,
        rate: row.rate?.amount,
      })),
    ).toEqual([
      { currency: "EUR", seconds: 19_800n, amount: 42_500n, rate: 7727n },
      { currency: "USD", seconds: 7200n, amount: 20_000n, rate: 10_000n },
    ]);

    const usdOnly = await reports().effectiveRate({ ...range, clientId: clientUsdId });
    expect(usdOnly).toHaveLength(1);
    expect(usdOnly[0]?.currency).toBe("USD");
    expect(await reports().effectiveRate({ ...range, billable: false })).toEqual([]);
  });
});

describe("reports repository budget burn", () => {
  it("burns hours and amount budgets in the period, keeping currencies separate", async () => {
    const workspaceId = await createWorkspace(database, "reports-budgets");
    const userId = await createUser(database);
    const ctx = await createMembership(database, workspaceId, userId);
    const clientId = await createClient(database, workspaceId);
    const usdClient = await createCurrencyClient(workspaceId, "USD");
    const hoursProject = await createProject(database, workspaceId, clientId);
    const amountProject = await createProject(database, workspaceId, clientId);
    const usdProject = await createProject(database, workspaceId, usdClient);
    const usdEntryProject = await createProject(database, workspaceId, usdClient);

    const rates = forWorkspace(database.db, ctx).repository(RatesRepository);
    await rates.set({
      scope: "workspace",
      unit: "hour",
      amount: decimal("50"),
      currency: "EUR",
    });
    await rates.set({
      scope: "client",
      clientId: usdClient,
      unit: "hour",
      amount: decimal("100"),
      currency: "USD",
    });

    const entries = forWorkspace(database.db, ctx).repository(TimeEntriesRepository);
    const entry = (projectId: string, startedAt: string, endedAt: string, billable = true) =>
      entries.create({
        userId,
        projectId,
        taskId: null,
        description: "Budget work",
        startedAt,
        endedAt,
        durationSeconds: 0n,
        billable,
        source: "web",
      });
    await entry(hoursProject, "2026-03-29T09:00:00Z", "2026-03-29T12:00:00Z");
    await entry(amountProject, "2026-03-29T09:00:00Z", "2026-03-29T09:30:00Z");
    await entry(usdProject, "2026-03-29T09:00:00Z", "2026-03-29T10:00:00Z");
    await entry(usdEntryProject, "2026-03-29T09:00:00Z", "2026-03-29T11:00:00Z");

    const budgets = forWorkspace(database.db, ctx).repository(BudgetsRepository);
    await budgets.upsert({
      projectId: hoursProject,
      kind: "hours",
      seconds: 7200n,
      thresholds: [decimal("0.5"), decimal("1")],
    });
    await budgets.upsert({
      projectId: amountProject,
      kind: "amount",
      amount: money(4000n, "EUR"),
      thresholds: [decimal("0.8"), decimal("1")],
    });
    await budgets.upsert({
      projectId: usdProject,
      kind: "amount",
      amount: money(10_000n, "EUR"),
    });

    const burns = await forWorkspace(database.db, ctx).repository(ReportsRepository).budgetBurn({
      from: "2026-03-29",
      to: "2026-03-29",
      timeZone: "Europe/Rome",
    });
    const byProject = new Map(burns.map((burn) => [burn.projectId, burn]));

    const hours = byProject.get(hoursProject);
    expect(hours?.kind).toBe("hours");
    expect(hours?.consumedSeconds).toBe(10_800n);
    expect(hours?.remainingSeconds).toBe(-3600n);
    expect(hours?.budgetSeconds).toBe(7200n);
    expect(hours?.status.kind).toBe("hours");
    expect(hours?.status.ratio.coefficient).toBe(15_000n);
    expect(hours?.crossed.map((value) => value.coefficient)).toEqual([5000n, 10_000n]);

    const amount = byProject.get(amountProject);
    expect(amount?.kind).toBe("amount");
    expect(amount?.budgetAmount).toEqual(money(4000n, "EUR"));
    expect(amount?.consumedAmount).toEqual(money(2500n, "EUR"));
    expect(amount?.remainingAmount).toEqual(money(1500n, "EUR"));
    expect(amount?.status.kind).toBe("amount");
    expect(amount?.otherAmounts).toEqual([]);

    const mixed = byProject.get(usdProject);
    expect(mixed?.consumedAmount).toEqual(money(0n, "EUR"));
    expect(mixed?.otherAmounts).toEqual([money(10_000n, "USD")]);

    expect(mixed?.status.ratio.coefficient).toBe(0n);
    expect(mixed?.consumedSeconds).toBe(3600n);

    const filtered = await forWorkspace(database.db, ctx).repository(ReportsRepository).budgetBurn({
      from: "2026-03-29",
      to: "2026-03-29",
      timeZone: "Europe/Rome",
      projectId: hoursProject,
    });
    expect(filtered.map((burn) => burn.projectId)).toEqual([hoursProject]);
  });

  it("returns no burns when the workspace has no active budgets", async () => {
    expect(
      await reports().budgetBurn({
        from: "2026-03-28",
        to: "2026-03-31",
        timeZone: "Europe/Rome",
        projectId: projectEurId,
      }),
    ).toEqual([]);
  });
});
