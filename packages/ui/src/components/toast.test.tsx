import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "./toast";

describe("Toast", () => {
  it("announces its title and description and exposes its action and close controls", async () => {
    const onOpenChange = vi.fn();
    const onAction = vi.fn();
    render(
      <ToastProvider>
        <Toast variant="success" open onOpenChange={onOpenChange}>
          <div>
            <ToastTitle>Entry saved</ToastTitle>
            <ToastDescription>The time entry is now billable.</ToastDescription>
          </div>
          <ToastAction altText="Undo the save" onClick={onAction}>
            Undo
          </ToastAction>
          <ToastClose label="Close notification" />
        </Toast>
        <ToastViewport />
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Entry saved");
    });
    const toast = screen.getByRole("status");
    expect(toast).toHaveTextContent("The time entry is now billable.");
    await expectNoAxeViolations(toast);

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onAction).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Close notification" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
