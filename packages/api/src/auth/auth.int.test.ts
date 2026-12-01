import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "../../../db/test/harness.ts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "./config";
import { parseAuthEnv } from "./env";
import type { MagicLinkSender } from "./mailer";
import { createSessionResolver } from "./resolver";
import { createWorkspaceLookup } from "./workspace";

const appUrl = "http://localhost:3000";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

function authFor(sendMagicLink: MagicLinkSender) {
  return createAuth({
    env: parseAuthEnv({
      NODE_ENV: "test",
      APP_URL: appUrl,
      BETTER_AUTH_SECRET: "integration-secret-at-least-32-characters",
    }),
    db: database.db,
    sendMagicLink,
  });
}

async function signIn(email: string) {
  const links: string[] = [];
  const auth = authFor(({ url }) => {
    links.push(url);
    return Promise.resolve();
  });

  const sent = await auth.handler(
    new Request(`${appUrl}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: appUrl },
      body: JSON.stringify({ email, name: "Magic Link" }),
    }),
  );
  expect(sent.status).toBe(200);
  expect(links).toHaveLength(1);

  const link = new URL(links[0] ?? "");
  const verified = await auth.handler(
    new Request(link, { headers: { origin: appUrl }, redirect: "manual" }),
  );
  expect(verified.status).toBe(302);

  const cookie = verified.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  expect(cookie).toContain("session_token=");

  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  expect(session).not.toBeNull();

  return { auth, cookie, userId: session?.user.id ?? "" };
}

describe("magic-link sign-in", () => {
  it("creates a user and a database session", async () => {
    const email = "magic-link@example.com";
    const { auth, cookie, userId } = await signIn(email);

    const rows = await database.sql<{ count: string }[]>`
      select count(*)::text as count from sessions where user_id = ${userId}
    `;
    expect(rows[0]?.count).toBe("1");

    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(session?.user.email).toBe(email);
  });

  it("resolves the session and the user's workspace for the API context", async () => {
    const { auth, cookie, userId } = await signIn(`resolver-${randomUUID()}@example.com`);

    const workspaceId = randomUUID();
    await database.sql`
      insert into workspaces (id, name, slug)
      values (${workspaceId}, 'Resolver', ${`resolver-${workspaceId}`})
    `;
    await database.sql`
      insert into memberships (workspace_id, user_id, role)
      values (${workspaceId}, ${userId}, 'owner')
    `;

    const resolver = createSessionResolver({
      auth,
      workspaces: createWorkspaceLookup(database.db),
    });
    const resolved = await resolver.resolve(new Request(appUrl, { headers: { cookie } }));

    expect(resolved.session?.userId).toBe(userId);
    expect(resolved.workspace).toEqual({ id: workspaceId, role: "owner" });
  });
});
