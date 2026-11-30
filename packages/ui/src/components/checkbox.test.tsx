import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Checkbox } from "./checkbox";

describe("Checkbox", () => {
  it("toggles with the pointer and exposes its state", async () => {
    const onCheckedChange = vi.fn();
    const { container } = render(
      <Checkbox aria-label="Billable" onCheckedChange={onCheckedChange} />,
    );
    const checkbox = screen.getByRole("checkbox", { name: "Billable" });
    expect(checkbox).not.toBeChecked();

    await userEvent.click(checkbox);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(checkbox).toBeChecked();
    await expectNoAxeViolations(container);
  });

  it("supports the indeterminate state", async () => {
    const { container } = render(<Checkbox aria-label="Select all" checked="indeterminate" />);
    expect(screen.getByRole("checkbox", { name: "Select all" })).toHaveAttribute(
      "aria-checked",
      "mixed",
    );
    await expectNoAxeViolations(container);
  });
});
