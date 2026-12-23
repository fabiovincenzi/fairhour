// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { PackSelector, countryFlag, packCountryLabel, packFlag } from "./pack-selector";

afterEach(cleanup);

const packs = [
  {
    id: "it",
    countries: ["IT"],
    name: "Italy",
    description: "Italian self-employed professionals.",
  },
  {
    id: "generic",
    countries: "any",
    name: "Generic",
    description: "Configurable VAT or no tax.",
  },
] as const;

describe("pack flags", () => {
  it("derives flags from ISO country codes and a globe for any country", () => {
    expect(countryFlag("IT")).toBe("🇮🇹");
    expect(countryFlag("it")).toBe("🇮🇹");
    expect(countryFlag("ITA")).toBe("");
    expect(packFlag(["IT", "DE"])).toBe("🇮🇹 🇩🇪");
    expect(packFlag("any")).toBe("🌐");
  });

  it("has localized country names for screen readers", () => {
    expect(packCountryLabel(["IT"], "en", "Any country")).toBe("Italy");
    expect(packCountryLabel(["it"], "en", "Any country")).toBe("Italy");
    expect(packCountryLabel(["IT", "DE"], "en", "Any country")).toBe("Italy, Germany");
    expect(packCountryLabel("any", "en", "Any country")).toBe("Any country");
  });
});

describe("PackSelector", () => {
  it("shows each pack with its flag, name and description", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <PackSelector packs={packs} selectedId="it" onChange={vi.fn()} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByRole("radio", { name: "Italy" })).toHaveProperty("checked", true);
    expect(screen.getByRole("radio", { name: "Generic" })).toHaveProperty("checked", false);
    expect(screen.getByText("Italian self-employed professionals.")).toBeTruthy();
    expect(screen.getByText("Configurable VAT or no tax.")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Italy" }).textContent).toBe("🇮🇹");
    expect(screen.getByRole("img", { name: "Any country" }).textContent).toBe("🌐");
  });

  it("notifies the selected pack", () => {
    const onChange = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <PackSelector packs={packs} selectedId="it" onChange={onChange} />
      </NextIntlClientProvider>,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Generic" }));
    expect(onChange).toHaveBeenCalledWith("generic");
  });
});
