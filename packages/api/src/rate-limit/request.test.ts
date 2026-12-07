import { describe, expect, it } from "vitest";
import { clientRateLimitKey } from "./request";

function request(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/auth/sign-in", { headers });
}

describe("clientRateLimitKey", () => {
  it("uses the first X-Forwarded-For hop and trims it", () => {
    expect(clientRateLimitKey(request({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1" }))).toBe(
      "203.0.113.7",
    );
  });

  it("falls back to X-Real-IP when the forwarded header is missing", () => {
    expect(clientRateLimitKey(request({ "x-real-ip": " 198.51.100.4 " }))).toBe("198.51.100.4");
  });

  it("ignores an empty first forwarded hop", () => {
    expect(
      clientRateLimitKey(
        request({ "x-forwarded-for": " , 10.0.0.1", "x-real-ip": "198.51.100.4" }),
      ),
    ).toBe("198.51.100.4");
  });

  it("shares the unknown bucket when no address is present", () => {
    expect(clientRateLimitKey(request())).toBe("unknown");
    expect(clientRateLimitKey(request({ "x-forwarded-for": "  " }))).toBe("unknown");
  });
});
