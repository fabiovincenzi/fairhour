import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { DurationText, formatClockDuration } from "./duration-text";

describe("DurationText", () => {
  it.each([
    [0n, false, "0:00"],
    [5400n, false, "1:30"],
    [3661n, false, "1:01"],
    [3661n, true, "1:01:01"],
    [-3661n, true, "-1:01:01"],
  ] as const)("formats %s seconds (showSeconds=%s) as %s", async (seconds, showSeconds, text) => {
    const { container } = render(<DurationText seconds={seconds} showSeconds={showSeconds} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("adds a machine-readable duration without words", () => {
    render(<DurationText seconds={5400n} data-testid="duration" />);
    const duration = screen.getByTestId("duration");
    expect(duration.tagName).toBe("TIME");
    expect(duration).toHaveAttribute("dateTime", "PT5400S");
  });

  it("exposes the formatter on its own", () => {
    expect(formatClockDuration(59n)).toBe("0:00");
    expect(formatClockDuration(59n, true)).toBe("0:00:59");
  });
});
