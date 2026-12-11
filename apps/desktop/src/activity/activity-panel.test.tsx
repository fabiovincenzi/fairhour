import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MemoryStorage } from "../test/memory-storage";
import { expectNoAxeViolations } from "../test/axe";
import { ActivityPanel } from "./activity-panel";
import { activityMessages } from "./messages";
import type { ActivitySample } from "./model";
import type { ActivitySource } from "./recorder";
import { ACTIVITY_STORAGE_KEY, readActivityState, writeActivityState } from "./store";

const copy = activityMessages.en;
const BASE = Date.UTC(2026, 4, 1, 9, 0, 0);

function iso(minutes: number): string {
  return new Date(BASE + minutes * 60_000).toISOString();
}

function sample(startMinutes: number, endMinutes: number): ActivitySample {
  return {
    app: { name: "Figma" },
    category: "design",
    startedAt: iso(startMinutes),
    endedAt: iso(endMinutes),
  };
}

function sourceReporting(name: string | null): ActivitySource {
  return { frontmost: vi.fn().mockResolvedValue(name === null ? null : { name }) };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("ActivityPanel", () => {
  it("is off by default with the privacy explanation and a one-click wipe", async () => {
    const storage = new MemoryStorage();
    const { container } = render(
      <ActivityPanel locale="en" storage={storage} source={sourceReporting(null)} />,
    );

    expect(screen.getByRole("heading", { name: copy.title })).toBeInTheDocument();
    expect(screen.getByText(copy.privacyNotice)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: copy.toggleLabel })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByText(copy.empty)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.wipeAction })).toBeDisabled();
    expect(storage.getItem(ACTIVITY_STORAGE_KEY)).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("renders the Italian copy", () => {
    render(
      <ActivityPanel locale="it" storage={new MemoryStorage()} source={sourceReporting(null)} />,
    );

    expect(screen.getByRole("heading", { name: activityMessages.it.title })).toBeInTheDocument();
  });

  it("confirms a suggestion through the handler and clears the local samples", async () => {
    const storage = new MemoryStorage();
    writeActivityState(storage, { enabled: false, samples: [sample(0, 30)] });
    const onConfirmSuggestion = vi.fn();
    const { container } = render(
      <ActivityPanel
        locale="en"
        storage={storage}
        source={sourceReporting(null)}
        onConfirmSuggestion={onConfirmSuggestion}
      />,
    );

    expect(screen.getByText("Figma")).toBeInTheDocument();
    expect(screen.getByText(copy.categoryDesign)).toBeInTheDocument();
    expect(screen.getByText("0:30")).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole("button", { name: copy.addAction }));

    expect(onConfirmSuggestion).toHaveBeenCalledWith(
      expect.objectContaining({ category: "design", durationSeconds: 30 * 60 }),
    );
    expect(screen.getByText(copy.addedStatus)).toBeInTheDocument();
    expect(screen.queryByText("Figma")).not.toBeInTheDocument();
    expect(readActivityState(storage).samples).toEqual([]);
  });

  it("dismisses a suggestion without adding it", async () => {
    const storage = new MemoryStorage();
    writeActivityState(storage, { enabled: false, samples: [sample(0, 30)] });
    const onConfirmSuggestion = vi.fn();
    render(
      <ActivityPanel
        locale="en"
        storage={storage}
        source={sourceReporting(null)}
        onConfirmSuggestion={onConfirmSuggestion}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: copy.dismissAction }));

    expect(onConfirmSuggestion).not.toHaveBeenCalled();
    expect(screen.getByText(copy.dismissedStatus)).toBeInTheDocument();
    expect(readActivityState(storage).samples).toEqual([]);
  });

  it("wipes every local sample in one click", async () => {
    const storage = new MemoryStorage();
    writeActivityState(storage, { enabled: false, samples: [sample(0, 30), sample(60, 90)] });
    render(<ActivityPanel locale="en" storage={storage} source={sourceReporting(null)} />);

    await userEvent.click(screen.getByRole("button", { name: copy.wipeAction }));

    expect(screen.getByText(copy.wipedStatus)).toBeInTheDocument();
    expect(screen.getByText(copy.empty)).toBeInTheDocument();
    expect(storage.getItem(ACTIVITY_STORAGE_KEY)).toBeNull();
  });

  it("starts collecting only after the user turns it on and proposes a long enough visit", async () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    let elapsedMinutes = 0;
    const now = (): string => iso(elapsedMinutes);
    render(
      <ActivityPanel
        locale="en"
        storage={storage}
        source={sourceReporting("Figma")}
        now={now}
        intervalMs={60_000}
      />,
    );

    const toggle = screen.getByRole("switch", { name: copy.toggleLabel });
    fireEvent.click(toggle);
    await act(async () => {
      await Promise.resolve();
    });

    expect(readActivityState(storage).enabled).toBe(true);
    expect(readActivityState(storage).samples).toHaveLength(1);

    for (let minute = 1; minute <= 5; minute += 1) {
      elapsedMinutes = minute;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
    }

    expect(screen.getByText("Figma")).toBeInTheDocument();
    expect(screen.getByText("0:05")).toBeInTheDocument();
    expect(screen.getByText(copy.collecting)).toBeInTheDocument();
  });

  it("stops collecting when turned off again", async () => {
    const storage = new MemoryStorage();
    writeActivityState(storage, { enabled: true, samples: [sample(0, 30)] });
    render(
      <ActivityPanel
        locale="en"
        storage={storage}
        source={sourceReporting(null)}
        now={() => iso(30)}
      />,
    );

    await userEvent.click(screen.getByRole("switch", { name: copy.toggleLabel }));

    expect(readActivityState(storage).enabled).toBe(false);
    expect(readActivityState(storage).samples).toHaveLength(1);
  });
});
