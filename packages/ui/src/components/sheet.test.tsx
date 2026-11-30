import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";

describe("Sheet", () => {
  it.each(["right", "left", "top", "bottom"] as const)(
    "opens on the %s side and closes from its trigger",
    async (side) => {
      render(
        <Sheet>
          <SheetTrigger asChild>
            <button type="button">Open filters</button>
          </SheetTrigger>
          <SheetContent side={side} closeLabel="Close filters">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>Narrow down the entries.</SheetDescription>
            </SheetHeader>
            <SheetFooter>
              <button type="button">Apply</button>
            </SheetFooter>
          </SheetContent>
        </Sheet>,
      );

      await userEvent.click(screen.getByRole("button", { name: "Open filters" }));
      const dialog = await screen.findByRole("dialog", { name: "Filters" });
      expect(dialog).toHaveAccessibleDescription("Narrow down the entries.");
      await expectNoAxeViolations(dialog);

      await userEvent.click(screen.getByRole("button", { name: "Close filters" }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    },
  );

  it("renders no close button when there is no label", async () => {
    render(
      <Sheet defaultOpen>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Details</SheetTitle>
          </SheetHeader>
        </SheetContent>
      </Sheet>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Details" });
    expect(screen.queryByRole("button", { name: /close/i })).not.toBeInTheDocument();
    await expectNoAxeViolations(dialog);
  });
});
