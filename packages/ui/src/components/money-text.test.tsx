import { money } from "@fairhour/money";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { MoneyText } from "./money-text";

describe("MoneyText", () => {
  it("formats the amount it receives with the given locale", async () => {
    const { container } = render(<MoneyText amount={money(123456n, "EUR")} locale="en" />);
    expect(screen.getByText("€1,234.56")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("forwards formatting options and HTML attributes", () => {
    render(
      <MoneyText
        amount={money(500n, "EUR")}
        locale="en"
        options={{ signDisplay: "always", currencyDisplay: "code" }}
        className="font-mono"
        title="Hourly rate"
      />,
    );
    const text = screen.getByTitle("Hourly rate");
    expect(text).toHaveTextContent("+EUR 5.00");
    expect(text).toHaveClass("font-mono");
  });

  it("does not change the amount it is given", () => {
    const amount = money(123456n, "EUR");
    render(<MoneyText amount={amount} locale="en" />);
    expect(amount.amount).toBe(123456n);
  });
});
