import { describe, expect, it, vi } from "vitest";

import { createDefaultTrayController, isTrayAvailable } from "./runtime";

const credentials = { serverUrl: "https://fairhour.example", token: "secret" };

describe("isTrayAvailable", () => {
  it("is false outside the Tauri WebView", () => {
    expect(isTrayAvailable({})).toBe(false);
  });

  it("is true when the Tauri internals are present", () => {
    expect(isTrayAvailable({ __TAURI_INTERNALS__: { invoke: vi.fn() } })).toBe(true);
  });
});

describe("createDefaultTrayController", () => {
  it("returns no controller in a plain browser", () => {
    expect(createDefaultTrayController(credentials, "en", {})).toBeNull();
  });

  it("builds a controller in the Tauri WebView", () => {
    const controller = createDefaultTrayController(credentials, "it", {
      __TAURI_INTERNALS__: { invoke: vi.fn() },
    });

    expect(controller).not.toBeNull();
    expect(controller?.getState()).toEqual({ projects: [], running: null, error: null });
  });
});
