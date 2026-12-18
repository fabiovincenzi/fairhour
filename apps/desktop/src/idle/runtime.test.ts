import { describe, expect, it, vi } from "vitest";

import { MemoryStorage } from "../test/memory-storage";
import { createDefaultIdleController, isIdleDetectionAvailable } from "./runtime";

const credentials = { serverUrl: "https://fairhour.example", token: "secret" };

describe("isIdleDetectionAvailable", () => {
  it("is false outside the Tauri WebView", () => {
    expect(isIdleDetectionAvailable({})).toBe(false);
  });

  it("is true when the Tauri internals are present", () => {
    expect(isIdleDetectionAvailable({ __TAURI_INTERNALS__: { invoke: vi.fn() } })).toBe(true);
  });
});

describe("createDefaultIdleController", () => {
  it("returns no controller in a plain browser", () => {
    expect(createDefaultIdleController(credentials, "en", {}, new MemoryStorage())).toBeNull();
  });

  it("builds a controller with the default threshold in the Tauri WebView", () => {
    const controller = createDefaultIdleController(
      credentials,
      "it",
      { __TAURI_INTERNALS__: { invoke: vi.fn().mockResolvedValue(null) } },
      new MemoryStorage(),
    );

    expect(controller).not.toBeNull();
    expect(controller?.getState()).toEqual({
      thresholdSeconds: 720,
      running: null,
      prompt: null,
      error: null,
      notice: null,
    });
  });
});
