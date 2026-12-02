import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { signIn } from "./auth";

async function showPreferences(page: Page) {
  if ((await page.locator('[data-testid="locale-select"]:visible').count()) > 0) return;
  await page.locator('[data-testid="preferences-toggle"]:visible').click();
  await expect(page.locator('[data-testid="locale-select"]:visible')).toBeVisible();
}

async function cookieValue(page: Page, name: string): Promise<string | undefined> {
  const cookie = (await page.context().cookies()).find((item) => item.name === name);
  return cookie === undefined ? undefined : decodeURIComponent(cookie.value);
}

test("renders the app shell without accessibility violations", async ({ page, request }) => {
  await signIn(page);

  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" }).first()).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);

  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = (await manifest.json()) as { name?: string; icons?: unknown[] };
  expect(body.name).toBe("Fairhour");
  expect(body.icons?.length).toBeGreaterThan(0);

  const offline = await request.get("/offline");
  expect(offline.ok()).toBe(true);
});

test("remembers the chosen locale and time zone", async ({ page }) => {
  await signIn(page);
  await showPreferences(page);

  await page.locator('[data-testid="locale-select"]:visible').selectOption("it");
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await expect.poll(async () => cookieValue(page, "FAIRHOUR_LOCALE")).toBe("it");

  await showPreferences(page);
  await page.locator('[data-testid="time-zone-select"]:visible').selectOption("Europe/Rome");
  await expect.poll(async () => cookieValue(page, "FAIRHOUR_TIME_ZONE")).toBe("Europe/Rome");

  await page.reload();
  await showPreferences(page);

  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await expect(page.locator('[data-testid="locale-select"]:visible')).toHaveValue("it");
  await expect(page.locator('[data-testid="time-zone-select"]:visible')).toHaveValue("Europe/Rome");
});
