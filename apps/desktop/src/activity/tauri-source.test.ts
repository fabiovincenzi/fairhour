import { describe, expect, it, vi } from "vitest";

import { createTauriActivitySource } from "./tauri-source";

describe("createTauriActivitySource", () => {
  it("reports no app outside the Tauri WebView", async () => {
    await expect(createTauriActivitySource({}).frontmost()).resolves.toBeNull();
  });

  it("invokes the activity command and validates its result", async () => {
    const invoke = vi.fn().mockResolvedValue({ name: "  Figma  " });

    const result = await createTauriActivitySource({
      __TAURI_INTERNALS__: { invoke },
    }).frontmost();

    expect(invoke).toHaveBeenCalledWith("activity_frontmost_app");
    expect(result).toEqual({ name: "Figma" });
  });

  it("keeps the identifier when the backend reports it", async () => {
    const invoke = vi.fn().mockResolvedValue({
      name: "Code",
      identifier: "com.microsoft.VSCode",
    });

    await expect(
      createTauriActivitySource({ __TAURI_INTERNALS__: { invoke } }).frontmost(),
    ).resolves.toEqual({ name: "Code", identifier: "com.microsoft.VSCode" });
  });

  it("returns null for an invalid result", async () => {
    const invoke = vi.fn().mockResolvedValue({ name: "" });

    await expect(
      createTauriActivitySource({ __TAURI_INTERNALS__: { invoke } }).frontmost(),
    ).resolves.toBeNull();
  });

  it("returns null when the command rejects", async () => {
    const invoke = vi.fn().mockRejectedValue(new Error("no permission"));

    await expect(
      createTauriActivitySource({ __TAURI_INTERNALS__: { invoke } }).frontmost(),
    ).resolves.toBeNull();
  });
});
