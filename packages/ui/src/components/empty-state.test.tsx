import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Button } from "./button";
import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("renders the title, description and action passed in", async () => {
    const { container } = render(
      <EmptyState
        title="No time tracked yet"
        description="Start the timer or add an entry by hand."
        icon={<svg viewBox="0 0 24 24" />}
        action={<Button>Add entry</Button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "No time tracked yet" })).toBeInTheDocument();
    expect(screen.getByText("Start the timer or add an entry by hand.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add entry" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("renders only the title when there is no more content", async () => {
    const { container } = render(<EmptyState title="Nothing here" />);
    expect(screen.getByRole("heading", { name: "Nothing here" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
