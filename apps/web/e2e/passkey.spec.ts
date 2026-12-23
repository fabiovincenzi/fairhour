import { expect, test, type Page } from "@playwright/test";

import { signIn } from "./auth";

/**
 * Attach a Chrome DevTools Protocol virtual authenticator, so the passkey ceremony runs without a
 * real fingerprint reader. The authenticator lives on the page target, so it survives the
 * navigation from the account page to sign-in.
 */
async function enableVirtualAuthenticator(page: Page): Promise<void> {
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

async function signOut(page: Page): Promise<void> {
  const signOutButton = page.getByRole("button", { name: "Sign out" }).filter({ visible: true });
  if ((await signOutButton.count()) === 0) {
    await page.locator('[data-testid="preferences-toggle"]:visible').click();
  }
  await signOutButton.first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

test("registers, lists and removes a passkey, then signs in with it", async ({ page }) => {
  await enableVirtualAuthenticator(page);
  const email = await signIn(page);

  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 2, name: "Passkeys" })).toBeVisible();
  await expect(page.getByText("You have not added a passkey yet.")).toBeVisible();

  await page.getByRole("button", { name: "Add passkey" }).click();
  await expect(page.getByText("Passkey added")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();

  await signOut(page);
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(page.getByText(email).first()).toBeAttached();

  await page.goto("/account");
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Passkey removed")).toBeVisible();
  await expect(page.getByText("You have not added a passkey yet.")).toBeVisible();
});
