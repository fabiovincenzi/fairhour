import { describe, expect, it, vi } from "vitest";

import { createTauriTrayBridge } from "./bridge";
import type { TrayMenu } from "./model";

const PROJECT_A = "4d1c2a3e-7b8f-4a6d-9c0e-5f6a7b8c9d0e";

const menu: TrayMenu = {
  statusLabel: "No timer running",
  primaryLabel: "Start timer",
  projectsLabel: "Projects",
  noProjectsLabel: "No projects yet",
  showLabel: "Show Fairhour",
  quitLabel: "Quit Fairhour",
  projects: [{ id: PROJECT_A, name: "Website", running: false }],
};

describe("createTauriTrayBridge", () => {
  it("does nothing outside the Tauri WebView", async () => {
    const invoke = vi.fn();
    const bridge = createTauriTrayBridge({});

    await expect(bridge.sync(menu)).resolves.toBeUndefined();
    await expect(bridge.setTitle("01:02", "Website · 01:02")).resolves.toBeUndefined();
    await expect(bridge.reset()).resolves.toBeUndefined();
    await expect(bridge.nextAction()).resolves.toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("passes the validated menu to the tray_sync command", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const bridge = createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke } });

    await bridge.sync(menu);

    expect(invoke).toHaveBeenCalledWith("tray_sync", { menu });
  });

  it("sends the title and tooltip to the tray_set_title command", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const bridge = createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke } });

    await bridge.setTitle("01:02", "Website · 01:02");

    expect(invoke).toHaveBeenCalledWith("tray_set_title", {
      title: "01:02",
      tooltip: "Website · 01:02",
    });
  });

  it("reads a toggle action from the backend", async () => {
    const invoke = vi.fn().mockResolvedValue({ kind: "toggle" });
    const bridge = createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke } });

    await expect(bridge.nextAction()).resolves.toEqual({ kind: "toggle" });
    expect(invoke).toHaveBeenCalledWith("tray_next_action");
  });

  it("reads a project action with its id", async () => {
    const invoke = vi.fn().mockResolvedValue({ kind: "project", projectId: PROJECT_A });
    const bridge = createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke } });

    await expect(bridge.nextAction()).resolves.toEqual({ kind: "project", projectId: PROJECT_A });
  });

  it("returns null for no action, an invalid action or a failed command", async () => {
    const none = vi.fn().mockResolvedValue(null);
    await expect(
      createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke: none } }).nextAction(),
    ).resolves.toBeNull();

    const invalid = vi.fn().mockResolvedValue({ kind: "project" });
    await expect(
      createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke: invalid } }).nextAction(),
    ).resolves.toBeNull();

    const failing = vi.fn().mockRejectedValue(new Error("no tray"));
    await expect(
      createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke: failing } }).nextAction(),
    ).resolves.toBeNull();
  });

  it("swallows a command failure when updating the tray", async () => {
    const invoke = vi.fn().mockRejectedValue(new Error("no tray"));
    const bridge = createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke } });

    await expect(bridge.sync(menu)).resolves.toBeUndefined();
    await expect(bridge.setTitle("", "Fairhour")).resolves.toBeUndefined();
    await expect(bridge.reset()).resolves.toBeUndefined();
  });

  it("resets the tray to its idle state", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const bridge = createTauriTrayBridge({ __TAURI_INTERNALS__: { invoke } });

    await bridge.reset();

    expect(invoke).toHaveBeenCalledWith("tray_reset");
  });
});
