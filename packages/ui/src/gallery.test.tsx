import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Gallery } from "./gallery";
import { expectNoAxeViolations } from "./test/axe";

describe("Gallery", () => {
  it("renders every primitive and passes an axe check", async () => {
    const { container } = render(<Gallery />);
    expect(screen.getByRole("heading", { name: "Fairhour UI gallery" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create invoice" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Show toast" }));
    await expectNoAxeViolations(container);
  });
});
