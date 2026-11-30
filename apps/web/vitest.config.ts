import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/i18n/**/*.ts"],
      // The next-intl request configuration needs the Next.js request scope; E2E covers it.
      exclude: ["src/i18n/**/*.test.ts", "src/i18n/request.ts"],
      reporter: ["text-summary", "lcov"],
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
    },
  },
});
