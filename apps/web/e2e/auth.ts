import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

const mailpitUrl = process.env.MAILPIT_URL ?? "http://localhost:8025";

interface MailpitSearch {
  readonly messages?: readonly { readonly ID: string }[];
}

interface MailpitMessage {
  readonly Text?: string;
}

/** A fresh address per test, so parallel tests never read each other's emails. */
export function uniqueEmail(): string {
  return `e2e-${randomUUID()}@example.com`;
}

/** Wait for the magic-link email to `email` in Mailpit and return the link it contains. */
export async function magicLinkFor(request: APIRequestContext, email: string): Promise<string> {
  let link = "";
  await expect
    .poll(
      async () => {
        const search = await request.get(`${mailpitUrl}/api/v1/search`, {
          params: { query: `to:"${email}"` },
        });
        if (!search.ok()) return "";
        const id = ((await search.json()) as MailpitSearch).messages?.[0]?.ID;
        if (id === undefined) return "";
        const message = await request.get(`${mailpitUrl}/api/v1/message/${id}`);
        const text = ((await message.json()) as MailpitMessage).Text ?? "";
        link = /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/.exec(text)?.[0] ?? "";
        return link;
      },
      { message: `magic-link email to ${email}`, timeout: 20_000 },
    )
    .not.toBe("");
  return link;
}

/** Request a magic link on the current auth page and follow it from Mailpit. */
export async function requestAndFollowMagicLink(page: Page, email: string): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Check your inbox" })).toBeVisible();
  await page.goto(await magicLinkFor(page.request, email));
}

/** Sign in as a new user through the magic link and land on the dashboard. */
export async function signIn(page: Page, email = uniqueEmail()): Promise<string> {
  await page.goto("/sign-in");
  await requestAndFollowMagicLink(page, email);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  return email;
}
