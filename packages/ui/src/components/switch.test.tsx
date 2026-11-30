import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Switch } from "./switch";

describe("Switch", () => {
  it("toggles with the pointer and calls the handler", async () => {
    const onCheckedChange = vi.fn();
    const { container } = render(
      <Switch aria-label="Send reminders" onCheckedChange={onCheckedChange} />,
    );
    const control = screen.getByRole("switch", { name: "Send reminders" });
    expect(control).toHaveAttribute("aria-checked", "false");

    await userEvent.click(control);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(control).toHaveAttribute("aria-checked", "true");
    await expectNoAxeViolations(container);
  });

  it("can start checked", async () => {
    const { container } = render(<Switch aria-label="Send reminders" defaultChecked />);
    expect(screen.getByRole("switch", { name: "Send reminders" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expectNoAxeViolations(container);
  });
});
