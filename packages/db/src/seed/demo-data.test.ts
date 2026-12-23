import { budgetStatus, hoursFromSeconds } from "@fairhour/core";
import { assertCurrencyCode, extend, money, price } from "@fairhour/money";
import { describe, expect, it } from "vitest";
import { buildDemoSeedData, DEMO_SEED } from "./demo-data.ts";

function required<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${label} in demo seed`);
  return value;
}

const data = buildDemoSeedData();

describe("buildDemoSeedData", () => {
  it("is deterministic across calls", () => {
    expect(buildDemoSeedData()).toEqual(data);
    expect(DEMO_SEED).toBe("fairhour-demo-seed-v1");
  });

  it("builds the three demo personas with their tax profiles", () => {
    expect(data.workspaces.map((workspace) => workspace.slug)).toEqual([
      "demo-giulia-bianchi-design",
      "demo-marco-rossi-sviluppo",
      "demo-alex-carter-studio",
    ]);
    expect(data.users.map((user) => user.email)).toEqual([
      "giulia.bianchi@demo.fairhour.dev",
      "marco.rossi@demo.fairhour.dev",
      "alex.carter@demo.fairhour.dev",
    ]);

    const workspaceBySlug = new Map(
      data.workspaces.map((workspace) => [required(workspace.slug, "slug"), workspace]),
    );
    const giulia = required(workspaceBySlug.get("demo-giulia-bianchi-design"), "Giulia workspace");
    const marco = required(workspaceBySlug.get("demo-marco-rossi-sviluppo"), "Marco workspace");
    const alex = required(workspaceBySlug.get("demo-alex-carter-studio"), "Alex workspace");

    expect(giulia).toMatchObject({ defaultCurrency: "EUR", defaultLocale: "it" });
    expect(marco).toMatchObject({ defaultCurrency: "EUR", defaultLocale: "it" });
    expect(alex).toMatchObject({
      defaultCurrency: "GBP",
      defaultLocale: "en",
      defaultTimeZone: "Europe/London",
    });

    const profilesOf = (workspaceId: string) =>
      data.taxProfiles.filter((profile) => profile.workspaceId === workspaceId);
    const giuliaProfile = required(
      profilesOf(required(giulia.id, "Giulia id"))[0],
      "Giulia profile",
    );
    const marcoProfile = required(profilesOf(required(marco.id, "Marco id"))[0], "Marco profile");
    const alexProfile = required(profilesOf(required(alex.id, "Alex id"))[0], "Alex profile");

    expect(giuliaProfile).toMatchObject({ packId: "it", country: "IT", isDefault: true });
    expect(marcoProfile).toMatchObject({ packId: "it", country: "IT", isDefault: true });
    expect(alexProfile).toMatchObject({ packId: "generic", country: "GB", isDefault: true });
    expect(giuliaProfile.config).toMatchObject({ regime: "forfettario" });
    expect(marcoProfile.config).toMatchObject({ regime: "ordinario" });
    expect(alexProfile.config).toMatchObject({
      taxLabel: "VAT",
      tax: { kind: "rate", rate: "20" },
    });

    for (const workspace of data.workspaces) {
      const workspaceId = required(workspace.id, "workspace id");
      const memberships = data.memberships.filter(
        (membership) => membership.workspaceId === workspaceId,
      );
      expect(memberships).toHaveLength(1);
      expect(memberships[0]).toMatchObject({ role: "owner", userId: workspace.createdBy });
      expect(data.users.some((user) => user.id === memberships[0]?.userId)).toBe(true);
    }
  });

  it("covers clients in several currencies", () => {
    const currencies = new Set(data.clients.map((client) => client.currency));
    expect(currencies).toEqual(new Set(["EUR", "CHF", "USD", "GBP", "CAD"]));
    for (const workspace of data.workspaces) {
      const workspaceId = required(workspace.id, "workspace id");
      const workspaceCurrencies = new Set(
        data.clients
          .filter((client) => client.workspaceId === workspaceId)
          .map((client) => client.currency),
      );
      expect(workspaceCurrencies.size).toBeGreaterThanOrEqual(2);
    }
  });

  it("includes fixed-price projects with their amounts and valid references", () => {
    const projectIds = new Set(data.projects.map((project) => required(project.id, "project id")));
    const clientIds = new Set(data.clients.map((client) => required(client.id, "client id")));

    const fixedProjects = data.projects.filter((project) => project.billingMode === "fixed");
    expect(fixedProjects).toHaveLength(3);
    for (const project of fixedProjects) {
      expect(required(project.fixedAmountMinor, "fixed amount")).toBeGreaterThan(0n);
      expect(required(project.fixedAmountCurrency, "fixed currency")).toMatch(/^[A-Z]{3}$/);
      expect(clientIds.has(required(project.clientId, "project client"))).toBe(true);
    }
    expect(new Set(fixedProjects.map((project) => project.currency))).toEqual(
      new Set(["EUR", "USD"]),
    );

    for (const task of data.tasks) {
      expect(projectIds.has(required(task.projectId, "task project"))).toBe(true);
    }
    for (const rate of data.rates) {
      if (rate.scope === "client")
        expect(clientIds.has(required(rate.clientId, "rate client"))).toBe(true);
      if (rate.scope === "project")
        expect(projectIds.has(required(rate.projectId, "rate project"))).toBe(true);
      if (rate.scope === "task") {
        expect(data.tasks.some((task) => task.id === rate.taskId)).toBe(true);
      }
    }
    for (const expense of data.expenses) {
      expect(required(expense.amountMinor, "expense amount")).toBeGreaterThan(0n);
      if (expense.kind === "mileage") expect(expense.unit).toBe("km");
      if (expense.projectId !== null && expense.projectId !== undefined) {
        expect(projectIds.has(expense.projectId)).toBe(true);
      }
    }
  });

  it("keeps every budget near an alert threshold based on tracked time", () => {
    const billableSecondsByProject = new Map<string, bigint>();
    for (const entry of data.timeEntries) {
      if (entry.billable !== true || entry.projectId === null || entry.projectId === undefined) {
        continue;
      }
      const seconds = required(entry.durationSeconds, "entry duration");
      billableSecondsByProject.set(
        entry.projectId,
        (billableSecondsByProject.get(entry.projectId) ?? 0n) + seconds,
      );
    }

    expect(data.budgets).toHaveLength(9);
    const ratios: { readonly kind: string; readonly ratio: number; readonly crossed: number }[] =
      [];
    for (const budget of data.budgets) {
      const projectId = required(budget.projectId, "budget project");
      const consumedSeconds = billableSecondsByProject.get(projectId) ?? 0n;
      expect(consumedSeconds).toBeGreaterThan(0n);

      if (budget.kind === "hours") {
        const budgetSeconds = required(budget.seconds, "hours budget");
        const status = budgetStatus({
          budget: { kind: "hours", seconds: budgetSeconds },
          consumed: consumedSeconds,
        });
        expect(status.kind).toBe("hours");
        const ratio = Number(status.consumed) / Number(status.budget);
        expect(ratio).toBeGreaterThan(0.7);
        expect(ratio).toBeLessThan(1.1);
        ratios.push({ kind: "hours", ratio, crossed: status.crossed.length });
      } else {
        const amountMinor = required(budget.amountMinor, "amount budget");
        const amountCurrency = assertCurrencyCode(
          required(budget.amountCurrency, "budget currency"),
        );
        const projectRate = required(
          data.rates.find(
            (rate) =>
              rate.scope === "project" && rate.projectId === projectId && rate.unit === "hour",
          ),
          `project hourly rate for ${projectId}`,
        );
        expect(projectRate.currency).toBe(amountCurrency);
        const consumed = extend(
          price(required(projectRate.amount, "rate amount"), amountCurrency),
          hoursFromSeconds(consumedSeconds, 2, "halfUp"),
          "halfUp",
        );
        const status = budgetStatus({
          budget: { kind: "amount", amount: money(amountMinor, amountCurrency) },
          consumed,
        });
        expect(status.kind).toBe("amount");
        const ratio = Number(status.consumed.amount) / Number(status.budget.amount);
        expect(ratio).toBeGreaterThan(0.7);
        expect(ratio).toBeLessThan(1.1);
        ratios.push({ kind: "amount", ratio, crossed: status.crossed.length });
      }
    }

    expect(ratios.some((entry) => entry.ratio >= 0.8 && entry.ratio < 1)).toBe(true);
    expect(ratios.some((entry) => entry.ratio < 0.8)).toBe(true);
    expect(ratios.some((entry) => entry.ratio > 1)).toBe(true);
    expect(ratios.some((entry) => entry.crossed >= 1)).toBe(true);
    expect(ratios.some((entry) => entry.crossed === 0)).toBe(true);
    expect(ratios.some((entry) => entry.crossed >= 2)).toBe(true);
  });

  it("generates months of non-overlapping, well-formed time entries per workspace", () => {
    for (const workspace of data.workspaces) {
      const workspaceId = required(workspace.id, "workspace id");
      const entries = data.timeEntries.filter((entry) => entry.workspaceId === workspaceId);
      expect(entries.length).toBeGreaterThan(150);

      const months = new Set(
        entries.map((entry) => required(entry.startedAt, "startedAt").toISOString().slice(0, 7)),
      );
      expect(months).toEqual(
        new Set(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]),
      );

      const sorted = [...entries].sort(
        (left, right) =>
          required(left.startedAt, "startedAt").getTime() -
          required(right.startedAt, "startedAt").getTime(),
      );
      let previousEnd: Date | null = null;
      for (const entry of sorted) {
        const startedAt = required(entry.startedAt, "startedAt");
        const endedAt = required(entry.endedAt, "endedAt");
        expect(endedAt.getTime()).toBeGreaterThan(startedAt.getTime());
        expect(required(entry.durationSeconds, "durationSeconds")).toBe(
          BigInt(endedAt.getTime() - startedAt.getTime()) / 1000n,
        );
        if (previousEnd !== null) {
          expect(startedAt.getTime()).toBeGreaterThanOrEqual(previousEnd.getTime());
        }
        previousEnd = endedAt;
      }
      expect(entries.some((entry) => entry.billable === false)).toBe(true);
      expect(entries.some((entry) => entry.source === "desktop")).toBe(true);
    }
    expect(data.timeEntryTags.length).toBeGreaterThan(50);
  });

  it("creates a draft invoice for each workspace with a matching fixed-price line", () => {
    expect(data.invoices).toHaveLength(3);
    expect(data.invoiceLines).toHaveLength(3);
    for (const invoice of data.invoices) {
      expect(invoice.status).toBe("draft");
      expect(invoice.periodFrom).toBeTruthy();
      expect(invoice.periodTo).toBeTruthy();
      const line = required(
        data.invoiceLines.find((candidate) => candidate.invoiceId === invoice.id),
        "invoice line",
      );
      expect(line.amountCurrency).toBe(invoice.currency);
      expect(line.unitPriceCurrency).toBe(invoice.currency);
      expect(required(line.amountMinor, "line amount")).toBeGreaterThan(0n);
      const project = required(
        data.projects.find((candidate) => candidate.id === line.projectId),
        "invoice project",
      );
      expect(project.billingMode).toBe("fixed");
      expect(line.amountMinor).toBe(project.fixedAmountMinor);
      expect(line.unit).toBe("lump-sum");
      expect(data.taxProfiles.some((profile) => profile.id === invoice.taxProfileId)).toBe(true);
    }
  });
});
