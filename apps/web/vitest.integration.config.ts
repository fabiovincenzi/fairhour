import { defineConfig } from "vitest/config";

// Integration tests need a real PostgreSQL. Each test file creates its own temporary database
// through the `@fairhour/db` harness, so files can run in parallel (Vitest's default).
export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
