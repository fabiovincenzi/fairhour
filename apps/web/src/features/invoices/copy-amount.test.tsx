// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { CopyAmount } from "./copy-amount";

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  writeText.mockReset();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
});

afterEach(cleanup);

function renderCopyAmount(value = "1268.80", label = "Total"): void {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CopyAmount value={value} label={label} />
    </NextIntlClientProvider>,
  );
}

describe("CopyAmount", () => {
  it("copies the plain decimal and announces the confirmation", async () => {
    writeText.mockResolvedValue(undefined);
    renderCopyAmount();

    fireEvent.click(screen.getByRole("button", { name: "Copy Total" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("1268.80");
    });
    const confirmation = await screen.findByRole("status");
    expect(confirmation.textContent).toBe("Copied");
  });

  it("announces a failure when the clipboard rejects", async () => {
    writeText.mockRejectedValue(new Error("clipboard unavailable"));
    renderCopyAmount("208.00", "Withholding");

    fireEvent.click(screen.getByRole("button", { name: "Copy Withholding" }));

    const failure = await screen.findByRole("status");
    expect(failure.textContent).toBe("Could not copy");
  });
});
