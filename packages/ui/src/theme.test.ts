import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const styles = readFileSync(path.join(import.meta.dirname, "styles.css"), "utf8");
const theme = readFileSync(
  path.join(import.meta.dirname, "../../config/tailwind/theme.css"),
  "utf8",
);

describe("design tokens", () => {
  it("imports the shared Tailwind theme from @fairhour/config", () => {
    expect(styles).toContain('@import "@fairhour/config/tailwind/theme.css"');
    expect(styles).toContain('@source "./"');
  });

  it("provides light and dark semantic variables", () => {
    expect(theme).toMatch(/:root\s*\{/);
    expect(theme).toMatch(/\.dark\s*\{/);
    expect(theme).toContain("--background:");
    expect(theme).toContain("--foreground:");
    expect(theme).toContain("--ring:");
  });

  it("keeps a visible focus indicator in the base layer", () => {
    expect(theme).toMatch(/:where\(:focus-visible\)\s*\{[^}]*outline:\s*2px solid var\(--ring\)/);
  });
});
