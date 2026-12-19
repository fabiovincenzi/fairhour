// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import { RateInheritance } from "./rate-inheritance";
import type { ResolvedRateDto } from "./types";

afterEach(cleanup);

function renderRate(props: Parameters<typeof RateInheritance>[0]): ReturnType<typeof render> {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <RateInheritance {...props} />
    </NextIntlClientProvider>,
  );
}

function resolved(
  source: ResolvedRateDto["source"],
  unit: ResolvedRateDto["unit"] = "hour",
  amount = "60.00000000",
): ResolvedRateDto {
  return { rate: { amount, currency: "EUR" }, unit, source };
}

describe("RateInheritance", () => {
  it("shows a rate inherited from the client with its unit", () => {
    renderRate({ context: "project", resolved: resolved("client") });
    expect(screen.getByText("Inherited from client: €60/h")).toBeTruthy();
  });

  it("distinguishes project, task and workspace sources", () => {
    renderRate({ context: "task", resolved: resolved("project", "hour", "70") });
    expect(screen.getByText("Inherited from project: €70/h")).toBeTruthy();
    cleanup();

    renderRate({ context: "task", resolved: resolved("task", "hour", "80") });
    expect(screen.getByText("Set on this task: €80/h")).toBeTruthy();
    cleanup();

    renderRate({ context: "project", resolved: resolved("project", "day", "500") });
    expect(screen.getByText("Set on this project: €500/d")).toBeTruthy();
    cleanup();

    renderRate({ context: "project", resolved: resolved("workspace", "hour", "50") });
    expect(screen.getByText("Inherited from workspace: €50/h")).toBeTruthy();
  });

  it("shows loading and unavailable states", () => {
    renderRate({ context: "project", resolved: undefined, loading: true });
    expect(screen.getByText("Resolving rate…")).toBeTruthy();
    cleanup();

    renderRate({ context: "project", resolved: undefined });
    expect(screen.getByText("No rate configured")).toBeTruthy();
  });
});
