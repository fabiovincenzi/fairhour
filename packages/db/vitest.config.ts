import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    exclude: ["test/**/*.int.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // The aggregate repositories need a real database: `test:integration` exercises them with
      // the harness and the isolation kit, so unit coverage measures the pure foundation only.
      exclude: [
        "src/**/*.test.ts",
        "src/migrate.ts",
        "src/repositories/invoices.ts",
        "src/repositories/tax-profiles.ts",
      ],
      reporter: ["text-summary", "lcov"],
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
    },
  },
});
