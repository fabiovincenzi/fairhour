import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    // Integration tests need PostgreSQL and run with `vitest.integration.config.ts`.
    exclude: ["src/**/*.int.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/i18n/**/*.ts", "src/lib/auth/paths.ts"],
      // The next-intl request configuration needs the Next.js request scope; E2E covers it.
      exclude: ["src/i18n/**/*.test.ts", "src/i18n/request.ts"],
      reporter: ["text-summary", "lcov"],
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
    },
  },
});
