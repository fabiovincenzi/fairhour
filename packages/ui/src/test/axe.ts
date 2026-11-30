import * as axe from "axe-core";
import { expect } from "vitest";

/**
 * Runs axe on a rendered subtree and asserts there are no violations. Page-level landmark rules
 * are off: components are tested in isolation, not as a complete document.
 */
export async function expectNoAxeViolations(container: Element): Promise<void> {
  const results = await axe.run(container, {
    rules: {
      // Components are tested in isolation, not as a complete document.
      region: { enabled: false },
      // jsdom has no layout or computed colours; the theme's contrast is checked in
      // packages/config/test/theme.test.ts (WCAG 2.2 AA).
      "color-contrast": { enabled: false },
    },
  });
  const violations = results.violations.map((violation) => ({
    id: violation.id,
    help: violation.help,
    targets: violation.nodes.map((node) => node.target.join(" ")),
  }));
  expect(violations).toEqual([]);
}
