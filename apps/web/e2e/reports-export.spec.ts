import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { createDatabaseClient, parseEnv } from "@fairhour/db";
import { expect, test } from "@playwright/test";

import { signIn } from "./auth";

interface SeededReport {
  readonly clientId: string;
  readonly clientName: string;
}

async function seedReport(email: string): Promise<SeededReport> {
  const database = createDatabaseClient(parseEnv());
  try {
    const [membership] = await database.sql<{ workspace_id: string; user_id: string }[]>`
      select m.workspace_id, m.user_id
      from memberships m
      join users u on u.id = m.user_id
      where u.email = ${email}
      limit 1
    `;
    if (membership === undefined) throw new Error("Signed-in user has no workspace");

    const clientId = randomUUID();
    const otherClientId = randomUUID();
    const projectId = randomUUID();
    const otherProjectId = randomUUID();
    const clientName = `Acme ${clientId.slice(0, 8)}`;
    await database.sql`
      insert into clients (id, workspace_id, name, country, currency)
      values
        (${clientId}, ${membership.workspace_id}, ${clientName}, 'IT', 'EUR'),
        (${otherClientId}, ${membership.workspace_id}, ${`Other ${otherClientId.slice(0, 8)}`}, 'IT', 'EUR')
    `;
    await database.sql`
      insert into projects (id, workspace_id, client_id, name, currency)
      values
        (${projectId}, ${membership.workspace_id}, ${clientId}, 'Website', 'EUR'),
        (${otherProjectId}, ${membership.workspace_id}, ${otherClientId}, 'Other project', 'EUR')
    `;
    await database.sql`
      insert into rates (workspace_id, scope, unit, amount, currency)
      values (${membership.workspace_id}, 'workspace', 'hour', '80', 'EUR')
    `;
    await database.sql`
      insert into time_entries
        (id, workspace_id, user_id, project_id, description, started_at, ended_at, duration_seconds, billable)
      values
        (${randomUUID()}, ${membership.workspace_id}, ${membership.user_id}, ${projectId},
         'Design review', '2026-03-02T08:00:00Z'::timestamptz, '2026-03-02T09:30:00Z'::timestamptz, 5400, true),
        (${randomUUID()}, ${membership.workspace_id}, ${membership.user_id}, ${projectId},
         'Internal sync', '2026-03-03T08:00:00Z'::timestamptz, '2026-03-03T09:00:00Z'::timestamptz, 3600, false),
        (${randomUUID()}, ${membership.workspace_id}, ${membership.user_id}, ${otherProjectId},
         'Other client work', '2026-03-04T08:00:00Z'::timestamptz, '2026-03-04T09:00:00Z'::timestamptz, 3600, true)
    `;
    return { clientId, clientName };
  } finally {
    await database.close();
  }
}

test("downloads the filtered report as CSV and PDF timesheet", async ({ page }) => {
  const email = await signIn(page);
  const { clientId, clientName } = await seedReport(email);

  await page.goto(
    `/reports?period=custom&from=2026-03-01&to=2026-03-31&groupBy=day&clientId=${clientId}&billable=true`,
  );
  await expect(page.getByRole("button", { name: "Export PDF" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();

  const [csvDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/);
  const csvPath = await csvDownload.path();
  expect(csvPath).not.toBeNull();
  const csv = readFileSync(csvPath, "utf8");
  expect(csv).toContain("ID,Project ID,Task ID,Description,Start,End,Billable,Tags");
  expect(csv).toContain("Design review");
  expect(csv).not.toContain("Internal sync");
  expect(csv).not.toContain("Other client work");

  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export PDF" }).click(),
  ]);
  expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);
  const pdfPath = await pdfDownload.path();
  expect(pdfPath).not.toBeNull();
  const pdf = readFileSync(pdfPath);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  const pdfText = pdf.toString("latin1");
  expect(pdfText).toContain(clientName);
  expect(pdfText).toContain("Design review");
  expect(pdfText).not.toContain("Internal sync");
});
