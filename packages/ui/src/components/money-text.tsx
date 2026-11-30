import { formatMoney } from "@fairhour/money";
import type { FormatMoneyOptions, Money } from "@fairhour/money";
import * as React from "react";

interface MoneyTextProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  /** The exact amount to show, in minor units. The component formats it and does no arithmetic. */
  readonly amount: Money;
  readonly locale: string | readonly string[];
  readonly options?: FormatMoneyOptions;
}

/** Renders a `Money` value with `@fairhour/money`; it never adds, rounds or converts amounts. */
const MoneyText = React.forwardRef<HTMLSpanElement, MoneyTextProps>(
  ({ amount, locale, options, ...props }, ref) => (
    <span ref={ref} {...props}>
      {formatMoney(amount, locale, options)}
    </span>
  ),
);
MoneyText.displayName = "MoneyText";

export { MoneyText };
export type { MoneyTextProps };
