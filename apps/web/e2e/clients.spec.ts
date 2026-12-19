import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { signIn } from "./auth";

async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

function clientRow(page: Page, name: string) {
  return page
    .getByRole("main")
    .getByRole("region", { name: "Your clients" })
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

async function createClient(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "New client" }).click();
  await expect(page.getByRole("heading", { name: "New client" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(clientRow(page, name)).toBeVisible();
}

test("creates, edits, archives and restores a client with accessible pages", async ({ page }) => {
  await signIn(page);
  await page.goto("/clients");
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "New client" }).click();
  await expect(page.getByRole("heading", { name: "New client" })).toBeVisible();
  await expectAccessible(page);

  const name = `E2E Client ${randomUUID()}`;
  const updatedName = `${name} updated`;
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Legal name").fill("E2E Legal");
  await page.getByLabel("Currency").selectOption("USD");
  await page.getByLabel(/Default hourly rate/).fill("75.50");
  await page.getByLabel("Duration rounding").selectOption("step");
  await page.getByLabel("Rounding step").selectOption("15");
  await page.getByLabel("Rounding direction").selectOption("up");
  await page.getByRole("button", { name: "Create client" }).click();

  const row = clientRow(page, name);
  await expect(row).toBeVisible();
  await expect(row).toContainText("USD");
  await expect(row).toContainText("75.50");

  await row.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("heading", { name: "Edit client" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(updatedName);
  await page.getByLabel(/Default hourly rate/).fill("90");
  await page.getByRole("button", { name: "Save" }).click();

  const updatedRow = clientRow(page, updatedName);
  await expect(updatedRow).toBeVisible();
  await expect(updatedRow).toContainText("90.00");
  await expect(clientRow(page, name)).toHaveCount(0);

  await updatedRow.getByRole("button", { name: "Archive" }).click();
  await expect(updatedRow).toHaveCount(0);
  await expect(page.getByText("Client archived.", { exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(clientRow(page, updatedName)).toBeVisible();
});

test("deletes a client and undoes the deletion", async ({ page }) => {
  await signIn(page);
  await page.goto("/clients");
  const name = `E2E Delete ${randomUUID()}`;
  await createClient(page, name);

  await clientRow(page, name).getByRole("button", { name: "Delete" }).click();
  await expect(clientRow(page, name)).toHaveCount(0);
  await expect(page.getByText("Client deleted.", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(clientRow(page, name)).toBeVisible();
});
