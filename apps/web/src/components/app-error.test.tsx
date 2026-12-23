// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../messages/en.json";
import { AppError } from "./app-error";

afterEach(cleanup);

function renderError(reset: () => void) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AppError reset={reset} />
    </NextIntlClientProvider>,
  );
}

describe("AppError", () => {
  it("shows a localized error and retries the failed segment", () => {
    const reset = vi.fn();
    renderError(reset);

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeTruthy();
    expect(screen.getByText("Something unexpected happened. Try again.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
