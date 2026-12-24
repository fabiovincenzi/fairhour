import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { requestAndFollowMagicLink, uniqueEmail } from "./auth";
import {
  FLOW_AMOUNTS,
  FLOW_CLIENT,
  FLOW_CLOCK,
  FLOW_DATE,
  FLOW_ENTRY,
  FLOW_PERIOD,
  FLOW_PROJECT,
  clientIdByName,
  reportPath,
  seedDefaultTaxProfile,
  seedDefaultWorkspaceRate,
} from "./critical-flow-fixtures";

// Run headless everywhere and keep a trace whenever the flow fails, even if a retry passes.
test.use({ headless: true, trace: "retain-on-failure" });

function clientRow(page: Page, name: string) {
  return page
    .getByRole("main")
    .getByRole("region", { name: "Your clients" })
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

test("signs up and runs a project from time tracking to invoice computation and PDF", async ({
  page,
}) => {
  // The browser uses a fixed Monday so the entries week, report defaults and invoice dates
  // never depend on the day CI runs.
  await page.clock.setFixedTime(FLOW_CLOCK);

  // Sign up through the magic link and land on the dashboard (creating the personal workspace).
  const email = uniqueEmail();
  await page.goto("/sign-up");
  await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
  await page.getByLabel("Name").fill("Critical Flow");
  await requestAndFollowMagicLink(page, email);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();

  // The app has no create-profile or workspace-rate path yet: seed both defaults.
  await seedDefaultTaxProfile(email);
  await seedDefaultWorkspaceRate(email);

  // Create the client with its hourly rate through the UI.
  await page.goto("/clients");
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();
  await page.getByRole("button", { name: "New client" }).click();
  await expect(page.getByRole("heading", { name: "New client" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(FLOW_CLIENT.name);
  await page.getByLabel(/Default hourly rate/).fill(FLOW_CLIENT.hourlyRate);
  await page.getByRole("button", { name: "Create client" }).click();
  const row = clientRow(page, FLOW_CLIENT.name);
  await expect(row).toBeVisible();
  await expect(row).toContainText("80.00");

  // Create a project for that client.
  await page.goto("/projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "New project" })).toBeVisible();
  await page.getByLabel("Client", { exact: true }).selectOption({ label: FLOW_CLIENT.name });
  await page.getByLabel("Name", { exact: true }).fill(FLOW_PROJECT.name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: FLOW_PROJECT.name })).toBeVisible();

  // Track 1.5 billable hours on the fixed day through the entry form.
  await page.goto("/entries");
  await expect(page.getByRole("heading", { level: 1, name: "Time entries" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Monday, March 2 – Sunday, March 8" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "New entry" }).click();
  const entryDialog = page.getByRole("dialog");
  await expect(entryDialog.getByRole("heading", { name: "New entry" })).toBeVisible();
  await entryDialog.getByLabel("Description", { exact: true }).fill(FLOW_ENTRY.description);
  await entryDialog
    .getByLabel("Project", { exact: true })
    .selectOption({ label: FLOW_PROJECT.name });
  await entryDialog.getByLabel("Start", { exact: true }).fill(FLOW_ENTRY.start);
  await entryDialog.getByLabel("End", { exact: true }).fill(FLOW_ENTRY.end);
  await entryDialog.getByRole("button", { name: "Create entry" }).click();
  await expect(page.getByText(FLOW_ENTRY.description, { exact: true })).toBeVisible();

  // The report over the fixed period shows the tracked time and its billable amount.
  const clientId = await clientIdByName(email, FLOW_CLIENT.name);
  await page.goto(reportPath(clientId));
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  const totals = page.getByRole("region", { name: "Totals" });
  await expect(totals).toBeVisible();
  await expect(totals).toContainText("1.5 h");
  await expect(totals).toContainText(FLOW_AMOUNTS.net);

  // The invoice computation builds the line from billable time and explains every amount.
  await page.goto("/invoices");
  await expect(page.getByRole("heading", { level: 1, name: "Invoices" })).toBeVisible();
  const clientSelect = page.getByLabel("Client", { exact: true });
  await expect(clientSelect).toBeVisible();
  await clientSelect.selectOption({ label: `${FLOW_CLIENT.name} (${FLOW_CLIENT.currency})` });
  await page.getByLabel("Issue date", { exact: true }).fill(FLOW_DATE);
  await page.getByLabel("Period start", { exact: true }).fill(FLOW_PERIOD.from);
  await page.getByLabel("Period end", { exact: true }).fill(FLOW_PERIOD.to);

  const summary = page.getByRole("region", { name: "Amounts" });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(FLOW_AMOUNTS.net);
  await expect(summary).toContainText(FLOW_AMOUNTS.vat);
  await expect(summary).toContainText(FLOW_AMOUNTS.total);

  const lines = page.getByRole("region", { name: "Billable lines" });
  await expect(lines).toContainText(FLOW_PROJECT.name);
  await expect(lines).toContainText("1.5 h");
  await expect(lines).toContainText(FLOW_AMOUNTS.net);

  const trace = page.getByRole("region", { name: "Explanation trace" });
  await expect(trace).toContainText("VAT");
  await expect(page.getByRole("note")).toContainText("Figures are informational");

  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.getByRole("heading", { name: "Invoice saved" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Issued");

  // Finally download the PDF timesheet for the same filtered report and check its content.
  await page.goto(reportPath(clientId));
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export PDF" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`timesheet-${FLOW_PERIOD.from}-${FLOW_PERIOD.to}.pdf`);
  const pdfPath = await download.path();
  expect(pdfPath).not.toBeNull();
  const pdf = readFileSync(pdfPath);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  const pdfText = pdf.toString("latin1");
  expect(pdfText).toContain(FLOW_CLIENT.name);
  expect(pdfText).toContain(FLOW_ENTRY.description);
});
