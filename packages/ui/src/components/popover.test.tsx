import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Button } from "./button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "./popover";

describe("Popover", () => {
  it("opens from its trigger, is labelled and closes", async () => {
    render(
      <Popover>
        <PopoverTrigger asChild>
          <Button>Open filters</Button>
        </PopoverTrigger>
        <PopoverContent aria-label="Filters">
          <p>Choose a date range.</p>
          <PopoverClose asChild>
            <Button variant="outline">Close</Button>
          </PopoverClose>
        </PopoverContent>
      </Popover>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Open filters" }));
    const popover = await screen.findByRole("dialog", { name: "Filters" });
    expect(popover).toHaveTextContent("Choose a date range.");
    await expectNoAxeViolations(popover);

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
