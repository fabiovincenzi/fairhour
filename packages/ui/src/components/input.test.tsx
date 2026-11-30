import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Input } from "./input";

describe("Input", () => {
  it("accepts text and forwards its accessible name", async () => {
    const { container } = render(<Input aria-label="Client name" />);
    const input = screen.getByRole("textbox", { name: "Client name" });
    await userEvent.type(input, "Acme");
    expect(input).toHaveValue("Acme");
    await expectNoAxeViolations(container);
  });

  it("renders the requested input type", () => {
    render(<Input aria-label="Hourly rate" type="number" />);
    expect(screen.getByRole("spinbutton", { name: "Hourly rate" })).toBeInTheDocument();
  });

  it("reflects the invalid state", () => {
    render(<Input aria-label="Email" aria-invalid />);
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveAttribute("aria-invalid", "true");
  });
});
