import { defineConfig } from "vitest/config";

// Integration tests need a real PostgreSQL, like `@fairhour/db`. Each test file gets its own
// database through `createTestDatabase` from the db harness, so files can run in parallel.
export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts", "test/**/*.int.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
