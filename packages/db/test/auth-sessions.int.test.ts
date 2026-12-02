import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth, createDrizzleDatabase, parseAuthEnv, type SendMagicLink } from "@fairhour/api";
import * as schema from "../src/schema/index.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

function sessionCookieFrom(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("better-auth.session_token="));
  return cookie?.split(";")[0] ?? "";
}

interface SessionRow {
  user_id: string;
  expires_at: string | Date;
}

interface UserRow {
  email: string;
}

describe("authentication against the DATA-002 tables", () => {
  it("persists a magic-link session in Postgres through the Drizzle adapter", async () => {
    const env = parseAuthEnv({ BETTER_AUTH_SECRET: "s".repeat(32) });
    let magicLinkUrl = "";
    const sendMagicLink: SendMagicLink = ({ email, url }) => {
      expect(email).toBe("user@example.com");
      magicLinkUrl = url;
    };

    const { handler, sessionResolver } = createAuth({
      database: createDrizzleDatabase(database.db, {
        users: schema.users,
        sessions: schema.sessions,
        accounts: schema.accounts,
        verifications: schema.verifications,
      }),
      env,
      sendMagicLink,
    });

    const signIn = new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({ email: "user@example.com" }),
    });
    const signInResponse = await handler(signIn);
    expect(signInResponse.status).toBe(200);
    expect(magicLinkUrl).toContain("/api/auth/magic-link/verify?token=");

    const verifyResponse = await handler(new Request(magicLinkUrl));
    const cookie = sessionCookieFrom(verifyResponse);
    expect(cookie).not.toBe("");

    const resolved = await sessionResolver.resolve(
      new Request("http://localhost:3000/api/trpc", { headers: { cookie } }),
    );
    expect(resolved.session?.userId).toBeTypeOf("string");
    expect(resolved.session?.userId).not.toBe("");

    const [session] = await database.sql.unsafe<SessionRow[]>(
      "select user_id, expires_at from sessions",
    );
    expect(session?.user_id).toBe(resolved.session?.userId);
    expect(new Date(session?.expires_at ?? "").getTime()).toBeGreaterThan(Date.now());

    const [user] = await database.sql.unsafe<UserRow[]>("select email from users");
    expect(user?.email).toBe("user@example.com");
  });
});
