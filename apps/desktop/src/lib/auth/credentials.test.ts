import { describe, expect, it } from "vitest";

import { MemoryStorage } from "../../test/memory-storage";
import {
  CREDENTIALS_STORAGE_KEY,
  clearCredentials,
  credentialsSchema,
  readCredentials,
  serverUrlSchema,
  writeCredentials,
} from "./credentials";

describe("serverUrlSchema", () => {
  it("accepts http and https servers and removes trailing slashes", () => {
    expect(serverUrlSchema.parse("http://localhost:3000/")).toBe("http://localhost:3000");
    expect(serverUrlSchema.parse(" https://fairhour.example/base/// ")).toBe(
      "https://fairhour.example/base",
    );
    expect(serverUrlSchema.parse("https://FairHour.Example")).toBe("https://fairhour.example");
  });

  it("rejects blank, malformed and non-http URLs", () => {
    for (const value of ["", "   ", "not a url", "ftp://example.com", "https://"]) {
      expect(serverUrlSchema.safeParse(value).success, value).toBe(false);
    }
  });
});

describe("credentialsSchema", () => {
  it("trims the token and accepts the server URL schema", () => {
    expect(
      credentialsSchema.parse({ serverUrl: "https://fairhour.example/", token: "  secret  " }),
    ).toEqual({ serverUrl: "https://fairhour.example", token: "secret" });
  });

  it("rejects a blank token and unknown keys", () => {
    expect(
      credentialsSchema.safeParse({ serverUrl: "https://x.example", token: " " }).success,
    ).toBe(false);
    expect(
      credentialsSchema.safeParse({
        serverUrl: "https://x.example",
        token: "secret",
        extra: true,
      }).success,
    ).toBe(false);
  });
});

describe("credentials storage", () => {
  it("returns null when nothing is saved", () => {
    expect(readCredentials(new MemoryStorage())).toBeNull();
  });

  it("validates and saves credentials, then reads them back", () => {
    const storage = new MemoryStorage();
    writeCredentials(storage, { serverUrl: "https://fairhour.example/", token: " secret " });

    expect(storage.getItem(CREDENTIALS_STORAGE_KEY)).toBe(
      JSON.stringify({ serverUrl: "https://fairhour.example", token: "secret" }),
    );
    expect(readCredentials(storage)).toEqual({
      serverUrl: "https://fairhour.example",
      token: "secret",
    });
  });

  it("removes corrupt JSON and entries that no longer match the schema", () => {
    const storage = new MemoryStorage();
    storage.setItem(CREDENTIALS_STORAGE_KEY, "{not json");
    expect(readCredentials(storage)).toBeNull();
    expect(storage.getItem(CREDENTIALS_STORAGE_KEY)).toBeNull();

    storage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify({ serverUrl: 1, token: true }));
    expect(readCredentials(storage)).toBeNull();
    expect(storage.getItem(CREDENTIALS_STORAGE_KEY)).toBeNull();
  });

  it("clears saved credentials", () => {
    const storage = new MemoryStorage();
    writeCredentials(storage, { serverUrl: "https://fairhour.example", token: "secret" });
    clearCredentials(storage);
    expect(storage.getItem(CREDENTIALS_STORAGE_KEY)).toBeNull();
  });
});
