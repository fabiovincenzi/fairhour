export type PaletteGroup = "navigation" | "actions";

export interface PaletteCommand {
  readonly id: string;
  readonly group: PaletteGroup;
  readonly label: string;
  readonly searchText?: string;
  readonly shortcut?: string;
}

/** Filter commands by a case-insensitive query over the label and extra search text. */
export function filterPaletteCommands<T extends PaletteCommand>(
  commands: readonly T[],
  query: string,
): readonly T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return commands;
  return commands.filter((command) => {
    const haystack = `${command.label} ${command.searchText ?? ""}`.toLowerCase();
    return haystack.includes(needle);
  });
}
