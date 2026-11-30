import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import { Combobox } from "./combobox";

const options = [
  { value: "acme", label: "Acme S.r.l." },
  { value: "globex", label: "Globex Corporation" },
  { value: "disabled", label: "Disabled client", disabled: true },
];

function renderCombobox(props: Partial<ComponentProps<typeof Combobox>> = {}) {
  return render(
    <Combobox
      aria-label="Client"
      options={options}
      placeholder="All clients"
      searchPlaceholder="Search clients"
      emptyText="No client found"
      {...props}
    />,
  );
}

describe("Combobox", () => {
  it("opens, searches and selects an option", async () => {
    const onValueChange = vi.fn();
    renderCombobox({ onValueChange });

    const trigger = screen.getByRole("combobox", { name: "Client" });
    expect(trigger).toHaveTextContent("All clients");
    await userEvent.click(trigger);

    const search = await screen.findByRole("combobox", { name: "Search clients" });
    await userEvent.type(search, "glob");
    expect(screen.getByRole("option", { name: "Globex Corporation" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Acme S.r.l." })).not.toBeInTheDocument();
    await expectNoAxeViolations(document.body);

    await userEvent.click(screen.getByRole("option", { name: "Globex Corporation" }));
    expect(onValueChange).toHaveBeenCalledWith("globex");
    expect(screen.getByRole("combobox", { name: "Client" })).toHaveTextContent(
      "Globex Corporation",
    );
  });

  it("shows the empty text when nothing matches", async () => {
    renderCombobox();
    await userEvent.click(screen.getByRole("combobox", { name: "Client" }));
    const search = await screen.findByRole("combobox", { name: "Search clients" });
    await userEvent.type(search, "zzzz");
    expect(screen.getByText("No client found")).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("stays on the controlled value until the parent changes it", async () => {
    const onValueChange = vi.fn();
    renderCombobox({ value: "acme", onValueChange });

    expect(screen.getByRole("combobox", { name: "Client" })).toHaveTextContent("Acme S.r.l.");
    await userEvent.click(screen.getByRole("combobox", { name: "Client" }));
    await userEvent.click(await screen.findByRole("option", { name: "Globex Corporation" }));
    expect(onValueChange).toHaveBeenCalledWith("globex");
    expect(screen.getByRole("combobox", { name: "Client" })).toHaveTextContent("Acme S.r.l.");
  });
});
