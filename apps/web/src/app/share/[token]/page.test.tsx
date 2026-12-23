// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../../messages/en.json";
import SharePage from "./page";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn<(input: { token: string }) => Promise<unknown>>(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: (namespace?: string) =>
    Promise.resolve((key: string) => (namespace === undefined ? key : `${namespace}.${key}`)),
  getLocale: () => Promise.resolve("en"),
}));

vi.mock("@/lib/trpc/server", () => ({
  createServerCaller: () =>
    Promise.resolve({
      shareLinks: { resolve: mocks.resolve },
    }),
}));

async function renderPage(token = "signed-token"): Promise<void> {
  const element = await SharePage({ params: Promise.resolve({ token }) });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {element}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  mocks.resolve.mockReset();
});

afterEach(cleanup);

describe("SharePage", () => {
  it("shows only the read-only report when the link resolves", async () => {
    mocks.resolve.mockResolvedValue({
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "day",
      groups: [
        {
          key: "2026-03-29",
          label: null,
          seconds: "7200",
          billableSeconds: "3600",
          amounts: [{ amount: "60.00", currency: "EUR" }],
        },
      ],
    });

    await renderPage();

    expect(mocks.resolve).toHaveBeenCalledWith({ token: "signed-token" });
    expect(screen.getByRole("heading", { name: "share.title" })).toBeTruthy();
    expect(screen.getByText("share.readOnly")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Report groups" })).toBeTruthy();
    expect(screen.getAllByText("€60.00")).toHaveLength(2);
  });

  it("shows the unavailable state for tampered, expired or revoked links", async () => {
    mocks.resolve.mockRejectedValue(new Error("not found"));

    await renderPage("bad-token");

    expect(screen.getByText("share.invalidTitle")).toBeTruthy();
    expect(screen.getByText("share.invalidDescription")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Report groups" })).toBeNull();
  });

  it("shows an empty state when the report has no matching entries", async () => {
    mocks.resolve.mockResolvedValue({
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "day",
      groups: [],
    });

    await renderPage();

    expect(screen.getByText("share.empty")).toBeTruthy();
    expect(screen.getByText("share.emptyDescription")).toBeTruthy();
  });
});
