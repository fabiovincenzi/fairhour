import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it, vi } from "vitest";
import type { SendMagicLink } from "./config";
import { parseAuthEnv } from "./env";
import { createAuth, createDrizzleDatabase } from "./index";

const env = parseAuthEnv({ BETTER_AUTH_SECRET: "s".repeat(32) });

function createTestAuth(sendMagicLink: SendMagicLink = () => undefined) {
  return createAuth({
    database: memoryAdapter({
      users: [],
      sessions: [],
      accounts: [],
      verifications: [],
      passkeys: [],
    }),
    env,
    sendMagicLink,
  });
}

function sessionCookieFrom(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("better-auth.session_token="));
  return cookie?.split(";")[0] ?? "";
}

describe("createAuth", () => {
  it("exposes a handler and a session resolver", () => {
    const { handler, sessionResolver, betterAuth } = createTestAuth();
    expect(typeof handler).toBe("function");
    expect(typeof sessionResolver.resolve).toBe("function");
    expect(betterAuth).toBeDefined();
  });

  it("signs in end to end with a magic link", async () => {
    let magicLinkUrl = "";
    const sendMagicLink = vi.fn<SendMagicLink>(({ email, url }) => {
      expect(email).toBe("user@example.com");
      magicLinkUrl = url;
    });
    const { handler, sessionResolver } = createTestAuth(sendMagicLink);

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
    expect(sendMagicLink).toHaveBeenCalledTimes(1);
    expect(magicLinkUrl).toContain("/api/auth/magic-link/verify?token=");

    const verifyResponse = await handler(new Request(magicLinkUrl));
    const cookie = sessionCookieFrom(verifyResponse);
    expect(cookie).not.toBe("");

    const sessionRequest = new Request("http://localhost:3000/api/trpc", {
      headers: { cookie },
    });
    const resolved = await sessionResolver.resolve(sessionRequest);
    expect(resolved.session).not.toBeNull();
    expect(resolved.session?.userId).toBeTypeOf("string");
    expect(resolved.session?.userId).not.toBe("");
    expect(resolved.workspace).toBeNull();
  });

  it("lists no passkeys for a signed-in user", async () => {
    let magicLinkUrl = "";
    const { handler } = createTestAuth(({ url }) => {
      magicLinkUrl = url;
    });

    await handler(
      new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "passkey@example.com" }),
      }),
    );
    const cookie = sessionCookieFrom(await handler(new Request(magicLinkUrl)));

    const response = await handler(
      new Request("http://localhost:3000/api/auth/passkey/list-user-passkeys", {
        headers: { cookie },
      }),
    );
    expect(response.status).toBe(200);
    const passkeys: unknown = await response.json();
    expect(passkeys).toEqual([]);
  });

  it("returns an anonymous request without a session cookie", async () => {
    const { sessionResolver } = createTestAuth();

    const request = new Request("http://localhost:3000/api/trpc");
    await expect(sessionResolver.resolve(request)).resolves.toEqual({
      session: null,
      workspace: null,
    });
  });
});

describe("createDrizzleDatabase", () => {
  it("returns the Better Auth drizzle adapter for the auth tables", () => {
    const adapter = createDrizzleDatabase(
      {},
      { users: {}, sessions: {}, accounts: {}, verifications: {} },
    );
    expect(typeof adapter).toBe("function");
  });
});
