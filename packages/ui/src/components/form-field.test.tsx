import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { FormField } from "./form-field";
import { Input } from "./input";

describe("FormField", () => {
  it("labels the control and wires the description and error with aria attributes", async () => {
    const { container } = render(
      <FormField
        label="Email"
        description="We only use it for invoices."
        error="Enter a valid email address."
        required
      >
        <Input type="email" />
      </FormField>,
    );

    const input = screen.getByRole("textbox", { name: "Email" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-required", "true");

    const describedBy = input.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(describedBy).toHaveLength(2);
    expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toEqual([
      "We only use it for invoices.",
      "Enter a valid email address.",
    ]);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address.");
    await expectNoAxeViolations(container);
  });

  it("omits aria attributes for the parts that are not given", async () => {
    const { container } = render(
      <FormField label="Client" id="client">
        <Input />
      </FormField>,
    );
    const input = screen.getByRole("textbox", { name: "Client" });
    expect(input).toHaveAttribute("id", "client");
    expect(input).not.toHaveAttribute("aria-describedby");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-required");
    await expectNoAxeViolations(container);
  });
});
