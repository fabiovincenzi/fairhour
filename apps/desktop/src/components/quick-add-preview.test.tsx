import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { messages } from "../i18n/messages";
import { expectNoAxeViolations } from "../test/axe";
import { QuickAddPreview } from "./quick-add-preview";

const copy = messages.en;

function renderPreview() {
  return render(
    <QuickAddPreview
      messages={copy}
      locale="en"
      now="2026-05-01T09:00:00Z"
      timeZone="Europe/Rome"
    />,
  );
}

describe("QuickAddPreview", () => {
  it("starts empty and passes axe", async () => {
    const { container } = renderPreview();

    expect(screen.getByText(copy.quickAddEmpty)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("shows the duration, description and high confidence of a parsed entry", async () => {
    renderPreview();
    await userEvent.type(screen.getByLabelText(copy.quickAddInputLabel), "2h30m writing");

    expect(screen.getByText("2:30:00")).toBeInTheDocument();
    expect(screen.getByText("writing")).toBeInTheDocument();
    expect(screen.getByText(copy.confidenceHigh)).toBeInTheDocument();
  });

  it("shows a warning and an error confidence", async () => {
    renderPreview();
    const input = screen.getByLabelText(copy.quickAddInputLabel);

    await userEvent.type(input, "3-4 meeting");
    expect(screen.getByText(copy.confidenceMedium)).toBeInTheDocument();

    await userEvent.clear(input);
    await userEvent.type(input, "banana");
    expect(screen.getByText(copy.confidenceLow)).toBeInTheDocument();
    expect(screen.getByText(copy.quickAddEmpty)).toBeInTheDocument();
  });
});
