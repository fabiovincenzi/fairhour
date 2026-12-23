import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The migration-drift test spawns drizzle-kit, which is slow when Turborepo runs packages in
    // parallel; the default 5 s is not enough on a busy runner.
    testTimeout: 30_000,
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
        "src/repositories/api-tokens.ts",
        "src/repositories/clients.ts",
        "src/repositories/projects.ts",
        "src/repositories/tasks.ts",
        "src/repositories/tags.ts",
        "src/repositories/gdpr.ts",
        "src/repositories/memberships.ts",
        "src/repositories/workspaces.ts",
        "src/repositories/users.ts",
        "src/repositories/webhooks.ts",
        "src/repositories/tax-profiles.ts",
        "src/repositories/invoices.ts",
        "src/repositories/share-links.ts",
        // The seed writes through Drizzle against PostgreSQL and is covered by
        // `test/seed.int.test.ts`; its pure generators have unit tests in `src/seed`.
        "src/seed/**",
      ],
      reporter: ["text-summary", "lcov"],
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
    },
  },
});
