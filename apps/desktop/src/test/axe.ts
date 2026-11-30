import * as axe from "axe-core";
import { expect } from "vitest";

/** Runs axe on a rendered subtree and asserts there are no violations. */
export async function expectNoAxeViolations(container: Element): Promise<void> {
  const results = await axe.run(container, {
    rules: {
      // Components are tested in isolation, not as a complete document.
      region: { enabled: false },
      // jsdom has no layout or computed colours; the shared theme tests check contrast.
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
