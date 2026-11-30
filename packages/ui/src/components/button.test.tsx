import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Button } from "./button";

describe("Button", () => {
  it("renders its children as the accessible name", async () => {
    const { container } = render(<Button>Save entry</Button>);
    expect(screen.getByRole("button", { name: "Save entry" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("calls the click handler once", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire when disabled", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("defaults to type button so it never submits a form by accident", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("type", "button");
  });

  it("renders its child with asChild", () => {
    render(
      <Button asChild>
        <a href="/entries">Entries</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Entries" })).toHaveAttribute("href", "/entries");
  });
});
