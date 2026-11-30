import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "../test/axe";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./select";

describe("Select", () => {
  it("opens, lists the options and selects one", async () => {
    render(
      <Select>
        <SelectTrigger aria-label="Project">
          <SelectValue placeholder="Select a project" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Projects</SelectLabel>
            <SelectItem value="website">Website</SelectItem>
            <SelectItem value="mobile">Mobile app</SelectItem>
          </SelectGroup>
          <SelectSeparator />
          <SelectItem value="other">Other</SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Project" });
    expect(trigger).toHaveTextContent("Select a project");
    await userEvent.click(trigger);

    expect(await screen.findByRole("option", { name: "Website" })).toBeInTheDocument();
    expect(screen.getByText("Projects")).toBeInTheDocument();
    await expectNoAxeViolations(document.body);

    await userEvent.click(screen.getByRole("option", { name: "Website" }));
    expect(screen.getByRole("combobox", { name: "Project" })).toHaveTextContent("Website");
  });

  it("keeps a controlled value", () => {
    render(
      <Select value="mobile">
        <SelectTrigger aria-label="Project">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="website">Website</SelectItem>
          <SelectItem value="mobile">Mobile app</SelectItem>
        </SelectContent>
      </Select>,
    );
    expect(screen.getByRole("combobox", { name: "Project" })).toHaveTextContent("Mobile app");
  });
});
