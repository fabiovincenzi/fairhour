import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";

describe("Card", () => {
  it("composes a header, content, footer and title", async () => {
    const { container } = render(
      <Card>
        <CardHeader>
          <CardTitle>March 2026</CardTitle>
          <CardDescription>Three clients, twelve entries.</CardDescription>
        </CardHeader>
        <CardContent>Total: €1,200.00</CardContent>
        <CardFooter>Due on 30 April</CardFooter>
      </Card>,
    );
    expect(screen.getByRole("heading", { name: "March 2026" })).toBeInTheDocument();
    expect(screen.getByText("Total: €1,200.00")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
