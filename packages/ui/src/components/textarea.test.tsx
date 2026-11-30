import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Textarea } from "./textarea";

describe("Textarea", () => {
  it("accepts multiple lines and exposes its label", async () => {
    const { container } = render(<Textarea aria-label="Notes" />);
    const textarea = screen.getByRole("textbox", { name: "Notes" });
    await userEvent.type(textarea, "First line{enter}Second line");
    expect(textarea).toHaveValue("First line\nSecond line");
    await expectNoAxeViolations(container);
  });

  it("reflects the invalid state", () => {
    render(<Textarea aria-label="Notes" aria-invalid />);
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveAttribute("aria-invalid", "true");
  });
});
