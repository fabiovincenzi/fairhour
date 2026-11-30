import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

describe("Tabs", () => {
  it("switches the visible panel and keeps the selected state", async () => {
    const { container } = render(
      <Tabs defaultValue="entries">
        <TabsList aria-label="Views">
          <TabsTrigger value="entries">Entries</TabsTrigger>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
        </TabsList>
        <TabsContent value="entries">No entries yet.</TabsContent>
        <TabsContent value="invoices">No invoices yet.</TabsContent>
      </Tabs>,
    );

    const entries = screen.getByRole("tab", { name: "Entries" });
    const invoices = screen.getByRole("tab", { name: "Invoices" });
    expect(entries).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("No entries yet.")).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await userEvent.click(invoices);
    expect(invoices).toHaveAttribute("aria-selected", "true");
    expect(entries).toHaveAttribute("aria-selected", "false");
    expect(screen.getByText("No invoices yet.")).toBeInTheDocument();
  });
});
