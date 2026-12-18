import { describe, expect, it, vi } from "vitest";

import { createTauriIdleSource } from "./tauri-source";

describe("createTauriIdleSource", () => {
  it("reports no idle time outside the Tauri WebView", async () => {
    await expect(createTauriIdleSource({}).idleSeconds()).resolves.toBeNull();
  });

  it("invokes the idle command and returns the validated seconds", async () => {
    const invoke = vi.fn().mockResolvedValue(780);

    await expect(
      createTauriIdleSource({ __TAURI_INTERNALS__: { invoke } }).idleSeconds(),
    ).resolves.toBe(780);
    expect(invoke).toHaveBeenCalledWith("idle_seconds");
  });

  it("returns null when the platform reports no idle time", async () => {
    const invoke = vi.fn().mockResolvedValue(null);

    await expect(
      createTauriIdleSource({ __TAURI_INTERNALS__: { invoke } }).idleSeconds(),
    ).resolves.toBeNull();
  });

  it("returns null for an invalid result", async () => {
    const invoke = vi.fn().mockResolvedValue(-1);

    await expect(
      createTauriIdleSource({ __TAURI_INTERNALS__: { invoke } }).idleSeconds(),
    ).resolves.toBeNull();
  });

  it("returns null when the command rejects", async () => {
    const invoke = vi.fn().mockRejectedValue(new Error("no permission"));

    await expect(
      createTauriIdleSource({ __TAURI_INTERNALS__: { invoke } }).idleSeconds(),
    ).resolves.toBeNull();
  });
});
