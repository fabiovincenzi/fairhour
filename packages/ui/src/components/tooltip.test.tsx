import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Button } from "./button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

describe("Tooltip", () => {
  it("shows its content on hover and focus", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button>Rounding</Button>
          </TooltipTrigger>
          <TooltipContent>Rounded to the nearest 15 minutes.</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );

    const trigger = screen.getByRole("button", { name: "Rounding" });
    await userEvent.hover(trigger);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Rounded to the nearest 15 minutes.");
    await expectNoAxeViolations(tooltip);

    await userEvent.unhover(trigger);
    trigger.focus();
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
  });
});
