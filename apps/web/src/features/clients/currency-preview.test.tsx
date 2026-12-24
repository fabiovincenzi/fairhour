// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import itMessages from "../../../messages/it.json";
import { CurrencyPreview } from "./currency-preview";

afterEach(cleanup);

function renderPreview(currency: string, locale = "en", messages = en): void {
  render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <CurrencyPreview currency={currency} />
    </NextIntlClientProvider>,
  );
}

describe("CurrencyPreview", () => {
  it("formats an example amount with the user's locale and the currency symbol", () => {
    renderPreview("CHF");

    const preview = screen.getByRole("status", { name: "Amount preview" });
    expect(preview.textContent).toContain("CHF");
    expect(preview.textContent).toMatch(/1,234\.50/);
  });

  it("uses the currency's own decimals and the given locale", () => {
    renderPreview("JPY");
    expect(screen.getByRole("status", { name: "Amount preview" }).textContent).toContain("123,450");
    cleanup();

    renderPreview("EUR", "it", itMessages);
    const preview = screen.getByRole("status", { name: "Anteprima importo" });
    expect(preview.textContent).toContain("1234,50");
    expect(preview.textContent).toContain("€");
  });

  it("updates the example when the currency changes", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CurrencyPreview currency="CHF" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("status").textContent).toMatch(/CHF\s1,234\.50/);

    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <CurrencyPreview currency="USD" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("status").textContent).toMatch(/\$\s?1,234\.50/);
  });
});
