import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import type { IdleController, IdleSnapshot } from "./controller";
import { IdlePanel } from "./idle-panel";
import { idleMessages } from "./messages";

const copy = idleMessages.en;
const credentials = { serverUrl: "https://fairhour.example", token: "secret" };
const ENTRY = "11111111-2222-4333-8444-555555555555";
const BASE: IdleSnapshot = {
  thresholdSeconds: 720,
  running: null,
  prompt: null,
  error: null,
  notice: null,
};

interface FakeController {
  readonly controller: IdleController;
  readonly setThresholdSeconds: Mock<IdleController["setThresholdSeconds"]>;
  readonly handleDecision: Mock<IdleController["handleDecision"]>;
  readonly start: Mock<IdleController["start"]>;
  readonly stop: Mock<IdleController["stop"]>;
}

function fakeController(initial: IdleSnapshot): FakeController {
  let state = initial;
  const listeners = new Set<() => void>();
  const start = vi.fn<IdleController["start"]>();
  const stop = vi.fn<IdleController["stop"]>();
  const setThresholdSeconds = vi.fn<IdleController["setThresholdSeconds"]>((seconds: number) => {
    state = { ...state, thresholdSeconds: seconds };
    for (const listener of listeners) listener();
    return true;
  });
  const handleDecision = vi.fn<IdleController["handleDecision"]>().mockResolvedValue(undefined);
  const controller: IdleController = {
    start,
    stop,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setThresholdSeconds,
    handleDecision,
  };
  return { controller, setThresholdSeconds, handleDecision, start, stop };
}

function renderPanel(fake: FakeController, locale: "en" | "it" = "en") {
  return render(
    <IdlePanel
      credentials={credentials}
      locale={locale}
      createController={() => fake.controller}
    />,
  );
}

describe("IdlePanel", () => {
  it("shows the configurable threshold and saves it", async () => {
    const fake = fakeController(BASE);
    const { container } = renderPanel(fake);

    expect(screen.getByRole("heading", { name: copy.title })).toBeInTheDocument();
    const input = screen.getByLabelText(copy.thresholdLabel);
    expect(input).toHaveValue(12);
    expect(screen.getByText(copy.thresholdDescription)).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await userEvent.clear(input);
    await userEvent.type(input, "5");
    await userEvent.click(screen.getByRole("button", { name: copy.saveAction }));

    expect(fake.setThresholdSeconds).toHaveBeenCalledWith(300);
    expect(screen.getByText(copy.savedStatus)).toBeInTheDocument();
  });

  it("rejects a threshold outside the allowed minutes", async () => {
    const fake = fakeController(BASE);
    renderPanel(fake);

    const input = screen.getByLabelText(copy.thresholdLabel);
    await userEvent.clear(input);
    await userEvent.type(input, "0");
    await userEvent.click(screen.getByRole("button", { name: copy.saveAction }));

    expect(fake.setThresholdSeconds).not.toHaveBeenCalled();
    expect(screen.getByText(copy.thresholdInvalid)).toBeInTheDocument();
  });

  it("asks keep or discard after an idle period", async () => {
    const fake = fakeController({
      ...BASE,
      running: { entryId: ENTRY, projectId: null, startedAt: "2026-05-01T09:00:00.000Z" },
      prompt: {
        entryId: ENTRY,
        entryStartedAt: "2026-05-01T09:00:00.000Z",
        idleStartedAt: "2026-05-01T09:00:00.000Z",
        returnedAt: "2026-05-01T09:12:00.000Z",
        idleSeconds: 720,
      },
    });
    const { container } = renderPanel(fake);

    expect(screen.getByText("Idle for 12 min: keep or discard?")).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole("button", { name: copy.keepAction }));
    expect(fake.handleDecision).toHaveBeenCalledWith("keep");

    await userEvent.click(screen.getByRole("button", { name: copy.discardAction }));
    expect(fake.handleDecision).toHaveBeenCalledWith("discard");
  });

  it("shows the server error and the decision notice", () => {
    const fake = fakeController({
      ...BASE,
      error: copy.trimFailed,
      notice: copy.keptStatus,
    });
    renderPanel(fake);

    expect(screen.getByRole("alert")).toHaveTextContent(copy.trimFailed);
    expect(screen.getByText(copy.keptStatus)).toBeInTheDocument();
  });

  it("renders the Italian copy", () => {
    renderPanel(fakeController(BASE), "it");

    expect(screen.getByRole("heading", { name: idleMessages.it.title })).toBeInTheDocument();
  });

  it("starts the controller and stops it when unmounted", () => {
    const fake = fakeController(BASE);
    const { unmount } = renderPanel(fake);

    expect(fake.start).toHaveBeenCalledTimes(1);
    unmount();
    expect(fake.stop).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when idle detection is unavailable", () => {
    const { container } = render(
      <IdlePanel credentials={credentials} locale="en" createController={() => null} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("uses the default controller factory when none is injected", () => {
    const { container } = render(<IdlePanel credentials={credentials} locale="en" />);

    expect(container).toBeEmptyDOMElement();
  });
});
