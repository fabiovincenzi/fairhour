import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Skeleton } from "./skeleton";

describe("Skeleton", () => {
  it("is decorative and hidden from assistive technology", async () => {
    const { container } = render(<Skeleton data-testid="skeleton" className="h-4 w-24" />);
    const skeleton = container.querySelector("[data-testid='skeleton']");
    expect(skeleton).toHaveAttribute("aria-hidden", "true");
    expect(skeleton).toHaveClass("h-4", "w-24");
    await expectNoAxeViolations(container);
  });
});
