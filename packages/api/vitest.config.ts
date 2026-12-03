import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    exclude: ["test/**/*.int.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // The financial routers need a real database: `test:integration` exercises every procedure
      // with the workspace repositories and the isolation fixtures, so unit coverage measures the
      // rest of the API.
      exclude: [
        "src/**/*.test.ts",
        "src/**/*.d.ts",
        "src/routers/shared.ts",
        "src/routers/rates.ts",
        "src/routers/budgets.ts",
        "src/routers/expenses.ts",
      ],
      reporter: ["text-summary", "lcov"],
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
    },
  },
});
