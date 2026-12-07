import { describe, expect, it } from "vitest";
import { apiRateLimitKey, clientRateLimitKey } from "./request";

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

describe("apiRateLimitKey", () => {
  it("uses the bearer token, so each personal access token has its own bucket", () => {
    expect(apiRateLimitKey(request({ authorization: "Bearer pat_12345" }))).toBe("pat_12345");
    expect(apiRateLimitKey(request({ authorization: "bearer   pat_12345 " }))).toBe("pat_12345");
  });

  it("falls back to the client identifier when the request carries no token", () => {
    expect(apiRateLimitKey(request({ "x-forwarded-for": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(apiRateLimitKey(request({ authorization: "Basic abc" }))).toBe("unknown");
    expect(apiRateLimitKey(request({ authorization: "Bearer   " }))).toBe("unknown");
  });
});
