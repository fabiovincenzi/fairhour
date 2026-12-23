import { randomUUID } from "node:crypto";

import { forWorkspace } from "@fairhour/db";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { ReportFilters } from "../filters";
import { loadReportExportData } from "./report-export-data";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

interface WorkspaceFixture {
  readonly workspaceId: string;
  readonly userId: string;
  readonly membershipId: string;
  readonly clientId: string;
  readonly projectId: string;
  readonly entryIds: readonly string[];
}

async function createWorkspaceFixture(label: string): Promise<WorkspaceFixture> {
  const sql = database.sql;
  const userId = randomUUID();
  const slug = `${label}-${randomUUID().slice(0, 8)}`;
  await sql`insert into users (id, name, email) values (${userId}, ${label}, ${`${userId}@example.com`})`;
  const [workspace] = await sql<{ id: string }[]>`
    insert into workspaces (name, slug) values (${label}, ${slug}) returning id
  `;
  if (workspace === undefined) throw new Error("workspace insert returned no row");
  const [membership] = await sql<{ id: string }[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspace.id}, ${userId}, 'owner') returning id
  `;
  if (membership === undefined) throw new Error("membership insert returned no row");
  const [client] = await sql<{ id: string }[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${workspace.id}, ${`${label} client`}, 'IT', 'EUR') returning id
  `;
  if (client === undefined) throw new Error("client insert returned no row");
  const [project] = await sql<{ id: string }[]>`
    insert into projects (workspace_id, client_id, name, currency)
    values (${workspace.id}, ${client.id}, ${`${label} project`}, 'EUR') returning id
  `;
  if (project === undefined) throw new Error("project insert returned no row");
  await sql`
    insert into rates (workspace_id, scope, unit, amount, currency)
    values (${workspace.id}, 'workspace', 'hour', '50', 'EUR')
  `;
  const entryIds: string[] = [];
  const insertEntry = async (
    description: string,
    startedAt: string,
    endedAt: string,
    seconds: number,
    billable: boolean,
  ): Promise<string> => {
    const [entry] = await sql<{ id: string }[]>`
      insert into time_entries
        (workspace_id, user_id, project_id, description, started_at, ended_at, duration_seconds, billable)
      values (
        ${workspace.id}, ${userId}, ${project.id}, ${description},
        ${startedAt}::timestamptz, ${endedAt}::timestamptz, ${seconds}, ${billable}
      )
      returning id
    `;
    if (entry === undefined) throw new Error("entry insert returned no row");
    return entry.id;
  };
  entryIds.push(
    await insertEntry("Design review", "2026-03-02T08:00:00Z", "2026-03-02T09:30:00Z", 5400, true),
  );
  entryIds.push(
    await insertEntry("Internal sync", "2026-03-10T08:00:00Z", "2026-03-10T09:00:00Z", 3600, false),
  );
  entryIds.push(
    await insertEntry("Outside period", "2026-04-02T08:00:00Z", "2026-04-02T09:00:00Z", 3600, true),
  );
  return {
    workspaceId: workspace.id,
    userId,
    membershipId: membership.id,
    clientId: client.id,
    projectId: project.id,
    entryIds,
  };
}

function filters(overrides: Partial<ReportFilters> = {}): ReportFilters {
  return {
    period: "custom",
    from: "2026-03-01",
    to: "2026-03-31",
    groupBy: "day",
    clientId: null,
    projectId: null,
    taskId: null,
    tagIds: [],
    billable: "all",
    ...overrides,
  };
}

describe("loadReportExportData", () => {
  it("loads only the filtered entries of the workspace with exact hourly amounts", async () => {
    const first = await createWorkspaceFixture("first");
    const second = await createWorkspaceFixture("second");
    const scope = forWorkspace(database.db, {
      workspaceId: first.workspaceId,
      userId: first.userId,
      membershipId: first.membershipId,
      role: "owner",
    });
    const profile = {
      id: first.userId,
      name: "First",
      email: "first@example.com",
      locale: "en" as const,
      timeZone: "UTC",
    };

    const data = await loadReportExportData({ scope, profile, filters: filters(), locale: null });
    expect(data.entries.map((entry) => entry.description)).toEqual([
      "Design review",
      "Internal sync",
    ]);
    expect(data.entries.every((entry) => !second.entryIds.includes(entry.id))).toBe(true);
    expect(data.entries.map((entry) => entry.amount)).toEqual([
      { amount: 7500n, currency: "EUR" },
      { amount: 0n, currency: "EUR" },
    ]);
    expect(data.currency).toBe("EUR");

    const billable = await loadReportExportData({
      scope,
      profile,
      filters: filters({ billable: "billable", clientId: first.clientId }),
      locale: "it-IT",
    });
    expect(billable.entries.map((entry) => entry.description)).toEqual(["Design review"]);
    expect(billable.locale).toBe("it-IT");
    expect(billable.client.name).toBe("first client");
  });

  it("applies the tag filter and maps tag names", async () => {
    const fixture = await createWorkspaceFixture("tagged");
    const sql = database.sql;
    const [tag] = await sql<{ id: string }[]>`
      insert into tags (workspace_id, name) values (${fixture.workspaceId}, 'Urgent') returning id
    `;
    const entryId = fixture.entryIds[0];
    if (tag === undefined || entryId === undefined) throw new Error("fixture insert failed");
    await sql`
      insert into time_entry_tags (workspace_id, time_entry_id, tag_id)
      values (${fixture.workspaceId}, ${entryId}, ${tag.id})
    `;

    const scope = forWorkspace(database.db, {
      workspaceId: fixture.workspaceId,
      userId: fixture.userId,
      membershipId: fixture.membershipId,
      role: "owner",
    });
    const data = await loadReportExportData({
      scope,
      profile: {
        id: fixture.userId,
        name: "Tagged",
        email: "tagged@example.com",
        locale: "en",
        timeZone: "UTC",
      },
      filters: filters({ tagIds: [tag.id] }),
      locale: null,
    });
    expect(data.entries).toHaveLength(1);
    expect(data.entries[0]?.tagNames).toEqual(["Urgent"]);
  });
});
