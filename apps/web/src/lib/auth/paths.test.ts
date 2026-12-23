import { describe, expect, it } from "vitest";

import { isPublicPath, safeCallbackPath } from "./paths";

describe("isPublicPath", () => {
  it.each([
    ["/sign-in", true],
    ["/sign-up", true],
    ["/check-email", true],
    ["/offline", true],
    ["/sign-in/extra", true],
    ["/share", true],
    ["/share/some-token", true],
    ["/shared", false],
    ["/", false],
    ["/account", false],
    ["/sign-inx", false],
  ])("%s → %s", (path, expected) => {
    expect(isPublicPath(path)).toBe(expected);
  });
});

describe("safeCallbackPath", () => {
  it.each([
    [undefined, "/"],
    [null, "/"],
    ["", "/"],
    ["/projects", "/projects"],
    ["/projects?tab=open#top", "/projects?tab=open#top"],
    ["https://evil.example/", "/"],
    ["//evil.example/", "/"],
    ["/\\evil.example", "/"],
    ["/path\\with-backslash", "/"],
    ["/ok\nSet-Cookie: x", "/"],
    ["javascript:alert(1)", "/"],
    ["/sign-in", "/"],
    ["/check-email?email=a", "/"],
  ])("%j → %s", (value, expected) => {
    expect(safeCallbackPath(value)).toBe(expected);
  });
});
