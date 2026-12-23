import { describe, expect, it } from "vitest";

import { filterPaletteCommands, type PaletteCommand } from "./commands";

const commands: readonly PaletteCommand[] = [
  { id: "dashboard", group: "navigation", label: "Dashboard", searchText: "/" },
  { id: "entries", group: "navigation", label: "Time entries", searchText: "/entries" },
  { id: "quick-add", group: "actions", label: "Quick add entry" },
];

describe("filterPaletteCommands", () => {
  it("returns every command for an empty query", () => {
    expect(filterPaletteCommands(commands, "")).toEqual(commands);
    expect(filterPaletteCommands(commands, "   ")).toEqual(commands);
  });

  it("filters by label or search text, ignoring case", () => {
    expect(filterPaletteCommands(commands, "ENTRIES").map((command) => command.id)).toEqual([
      "entries",
    ]);
    expect(filterPaletteCommands(commands, "quick").map((command) => command.id)).toEqual([
      "quick-add",
    ]);
    expect(filterPaletteCommands(commands, "/").map((command) => command.id)).toEqual([
      "dashboard",
      "entries",
    ]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterPaletteCommands(commands, "unknown")).toEqual([]);
  });
});
