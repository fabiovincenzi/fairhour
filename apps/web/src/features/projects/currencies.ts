/** Common ISO 4217 currency codes offered by the web forms. */
export const COMMON_CURRENCIES: readonly string[] = Object.freeze([
  "EUR",
  "USD",
  "GBP",
  "CHF",
  "JPY",
  "CAD",
  "AUD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "RON",
  "BGN",
  "BRL",
  "INR",
  "CNY",
  "NZD",
  "SGD",
  "HKD",
  "KRW",
  "MXN",
  "ZAR",
  "AED",
]);

/** The common list, keeping the current value selectable even when it is not in it. */
export function currencyOptions(current: string): readonly string[] {
  if (current === "" || COMMON_CURRENCIES.includes(current)) return COMMON_CURRENCIES;
  return [current, ...COMMON_CURRENCIES];
}
