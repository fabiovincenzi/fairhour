import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Credentials } from "../lib/auth/credentials";
import type { TrayController, TraySnapshot } from "./controller";
import { TrayTimer } from "./tray-timer";

const credentials: Credentials = { serverUrl: "https://fairhour.example", token: "secret" };

function fakeController(snapshot: TraySnapshot): {
  readonly controller: TrayController;
  readonly start: ReturnType<typeof vi.fn>;
  readonly stop: ReturnType<typeof vi.fn>;
} {
  const start = vi.fn();
  const stop = vi.fn();
  const controller: TrayController = {
    refresh: vi.fn().mockResolvedValue(undefined),
    handleAction: vi.fn().mockResolvedValue(undefined),
    start,
    stop,
    getState: () => snapshot,
    subscribe: () => () => {
      // No native updates in the test.
    },
  };
  return { controller, start, stop };
}

describe("TrayTimer", () => {
  it("renders nothing outside the Tauri WebView", () => {
    const { container } = render(<TrayTimer credentials={credentials} locale="en" />);

    expect(container).toBeEmptyDOMElement();
  });

  it("starts the tray on mount and stops it on unmount", () => {
    const { controller, start, stop } = fakeController({
      projects: [],
      running: null,
      error: null,
    });
    const createController = vi.fn().mockReturnValue(controller);

    const { unmount } = render(
      <TrayTimer credentials={credentials} locale="en" createController={createController} />,
    );

    expect(createController).toHaveBeenCalledWith(credentials, "en");
    expect(start).toHaveBeenCalledTimes(1);

    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("shows the localized error when the tray cannot reach the server", () => {
    const { controller } = fakeController({
      projects: [],
      running: null,
      error: "Could not load your Fairhour projects.",
    });

    render(<TrayTimer credentials={credentials} locale="en" createController={() => controller} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load your Fairhour projects.");
  });
});
