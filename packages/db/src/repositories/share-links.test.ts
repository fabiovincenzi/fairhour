import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createShareLinkToken,
  hashShareLinkToken,
  reportShareParamsSchema,
  verifyShareLinkToken,
} from "./share-links.ts";

const SECRET = "share-link-test-secret-0123456789abcdef";
const ID = "00000000-0000-4000-8000-000000000001";
const EXPIRES_AT = "2030-01-01T00:00:00.000Z";
const AT = "2026-06-01T12:00:00.000Z";

describe("share link tokens", () => {
  it("signs the id and payload as id.payload.HMAC and hashes the token", () => {
    const token = createShareLinkToken({ id: ID, expiresAt: EXPIRES_AT, secret: SECRET });
    const parts = token.split(".");

    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe(ID);
    expect(parts[1]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(parts[2]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(hashShareLinkToken(token)).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hashShareLinkToken(token)).not.toBe(token);
  });

  it("verifies a valid token before its expiry", () => {
    const token = createShareLinkToken({ id: ID, expiresAt: EXPIRES_AT, secret: SECRET });
    expect(verifyShareLinkToken(token, SECRET, AT)).toEqual({
      id: ID,
      expiresAt: EXPIRES_AT,
    });
  });

  const tampered: readonly [string, (token: string) => string][] = [
    ["a tampered signature", (token) => `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`],
    [
      "a tampered payload",
      (token) => {
        const [id, payload, signature] = token.split(".");
        return `${id ?? ""}.${payload ?? ""}x.${signature ?? ""}`;
      },
    ],
    [
      "a tampered id",
      (token) => {
        const [, payload, signature] = token.split(".");
        return `00000000-0000-4000-8000-000000000002.${payload ?? ""}.${signature ?? ""}`;
      },
    ],
    ["a malformed token", (token) => `${token}.extra`],
  ];

  it.each(tampered)("rejects %s", (_label, tamper) => {
    const token = createShareLinkToken({ id: ID, expiresAt: EXPIRES_AT, secret: SECRET });
    expect(verifyShareLinkToken(tamper(token), SECRET, AT)).toBeNull();
  });

  it("rejects a token signed with a different secret", () => {
    const token = createShareLinkToken({ id: ID, expiresAt: EXPIRES_AT, secret: SECRET });
    expect(verifyShareLinkToken(token, `${SECRET}-other`, AT)).toBeNull();
  });

  it("rejects an expired token at and after its expiry", () => {
    const token = createShareLinkToken({ id: ID, expiresAt: EXPIRES_AT, secret: SECRET });
    expect(verifyShareLinkToken(token, SECRET, EXPIRES_AT)).toBeNull();
    expect(verifyShareLinkToken(token, SECRET, "2030-01-01T00:00:01.000Z")).toBeNull();
    expect(verifyShareLinkToken(token, SECRET, "2029-12-31T23:59:59.999Z")).not.toBeNull();
  });

  it("rejects malformed tokens without throwing", () => {
    for (const token of ["", "not-a-token", "a.b", "a.b.c", "....", `${ID}..signature`]) {
      expect(verifyShareLinkToken(token, SECRET, AT)).toBeNull();
    }
    expect(verifyShareLinkToken("a.b.c", "", AT)).toBeNull();
  });
});

describe("reportShareParamsSchema", () => {
  const params = {
    from: "2026-03-01",
    to: "2026-03-31",
    timeZone: "Europe/Rome",
    groupBy: "day",
  } as const;

  it("accepts the report filters and rejects reversed ranges or bad time zones", () => {
    expect(reportShareParamsSchema.parse(params)).toEqual(params);
    expect(() => reportShareParamsSchema.parse({ ...params, from: "2026-04-01" })).toThrow();
    expect(() => reportShareParamsSchema.parse({ ...params, timeZone: "Not/AZone" })).toThrow();
    expect(() => reportShareParamsSchema.parse({ ...params, extra: true })).toThrow();
  });
});
