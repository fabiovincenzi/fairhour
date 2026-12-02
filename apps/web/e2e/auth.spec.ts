import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { requestAndFollowMagicLink, signIn, uniqueEmail } from "./auth";

test("signs in with a magic link through Mailpit and lands on the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const email = uniqueEmail();
  await requestAndFollowMagicLink(page, email);

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(page.getByText(email).first()).toBeAttached();
});

test("redirects signed-out users to sign-in and back to the page they wanted", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);

  await requestAndFollowMagicLink(page, uniqueEmail());

  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
});

test("never shows auth pages to signed-in users", async ({ page }) => {
  await signIn(page);

  for (const path of ["/sign-in", "/sign-up", "/check-email"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/$/);
  }
});

test("signs up with a name, edits the account and signs out", async ({ page }) => {
  await page.goto("/sign-up");
  await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
  await page.getByLabel("Name").fill("Ada Lovelace");
  await requestAndFollowMagicLink(page, uniqueEmail());
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();

  await page.goto("/account");
  const accountForm = page.getByRole("main");
  await expect(accountForm.getByLabel("Name")).toHaveValue("Ada Lovelace");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await accountForm.getByLabel("Name").fill("Ada King");
  await accountForm.getByLabel("Time zone").selectOption("Europe/Rome");
  await accountForm.getByRole("button", { name: "Save" }).click();
  await expect(accountForm.getByRole("status")).toHaveText("Saved");

  await page.reload();
  await expect(accountForm.getByLabel("Name")).toHaveValue("Ada King");
  await expect(accountForm.getByLabel("Time zone")).toHaveValue("Europe/Rome");

  const signOut = page.getByRole("button", { name: "Sign out" }).filter({ visible: true });
  if ((await signOut.count()) === 0) {
    await page.locator('[data-testid="preferences-toggle"]:visible').click();
  }
  await signOut.first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
});

test("rejects an invalid magic link", async ({ page }) => {
  await page.goto(
    "/api/auth/magic-link/verify?token=not-a-token&callbackURL=%2F&errorCallbackURL=%2Fsign-in",
  );
  await expect(page).toHaveURL(/\/sign-in\?error=/);
  await expect(page.getByRole("alert")).toBeVisible();
});
