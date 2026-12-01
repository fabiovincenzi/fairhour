import { describe, expect, it } from "vitest";

import webPackage from "../../../package.json" with { type: "json" };
import {
  getSourceCodeUrl,
  resolveSourceCodeUrl,
  SOURCE_REPOSITORY_URL,
  sourceCodeVersion,
} from "./source-code-url";

describe("resolveSourceCodeUrl", () => {
  it("points at the upstream repository at the running version by default", () => {
    expect(resolveSourceCodeUrl(undefined, "1.2.3")).toBe(`${SOURCE_REPOSITORY_URL}/tree/1.2.3`);
    expect(resolveSourceCodeUrl("", "1.2.3")).toBe(`${SOURCE_REPOSITORY_URL}/tree/1.2.3`);
    expect(resolveSourceCodeUrl("   ", "1.2.3")).toBe(`${SOURCE_REPOSITORY_URL}/tree/1.2.3`);
  });

  it("lets SOURCE_CODE_URL override the link", () => {
    expect(resolveSourceCodeUrl("https://example.com/fairhour", "1.2.3")).toBe(
      "https://example.com/fairhour",
    );
    expect(resolveSourceCodeUrl("  https://example.com/fairhour  ", "1.2.3")).toBe(
      "https://example.com/fairhour",
    );
  });

  it("rejects an override that is not an http(s) URL", () => {
    expect(() => resolveSourceCodeUrl("not-a-url", "1.2.3")).toThrow();
    expect(() => resolveSourceCodeUrl("ftp://example.com/source", "1.2.3")).toThrow();
  });

  it("rejects an empty running version", () => {
    expect(() => resolveSourceCodeUrl(undefined, " ")).toThrow();
  });
});

describe("getSourceCodeUrl", () => {
  it("reads SOURCE_CODE_URL from the environment when it is set", () => {
    expect(getSourceCodeUrl({ SOURCE_CODE_URL: "https://example.com/source" })).toBe(
      "https://example.com/source",
    );
  });

  it("falls back to the upstream repository and the package version", () => {
    expect(getSourceCodeUrl({})).toBe(`${SOURCE_REPOSITORY_URL}/tree/${webPackage.version}`);
    expect(sourceCodeVersion).toBe(webPackage.version);
  });
});
