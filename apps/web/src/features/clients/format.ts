import { assertCurrencyCode, formatPrice, price } from "@fairhour/money";

/** Remove insignificant leading and trailing zeros from a decimal string. */
export function trimDecimal(value: string): string {
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [integerPart = "0", fractionPart = ""] = unsigned.split(".");
  const normalizedInteger = integerPart.replace(/^0+(?=\d)/, "") || "0";
  const normalizedFraction = fractionPart.replace(/0+$/, "");
  const body =
    normalizedFraction === "" ? normalizedInteger : `${normalizedInteger}.${normalizedFraction}`;
  if (body === "0") return body;
  return negative ? `-${body}` : body;
}

/** Format an amount in its currency, keeping at least the currency's usual decimals. */
export function formatMoneyAmount(amount: string, currency: string, locale: string): string {
  const normalized = trimDecimal(amount);
  try {
    return formatPrice(price(normalized, assertCurrencyCode(currency)), locale);
  } catch {
    return `${normalized} ${currency}`;
  }
}
