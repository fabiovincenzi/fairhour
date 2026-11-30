import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Badge } from "./badge";

describe("Badge", () => {
  it.each([
    "default",
    "secondary",
    "destructive",
    "outline",
    "success",
    "warning",
    "danger",
    "info",
  ] as const)("renders the %s variant with its child as text", async (variant) => {
    const { container } = render(<Badge variant={variant}>Paid</Badge>);
    expect(screen.getByText("Paid")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
