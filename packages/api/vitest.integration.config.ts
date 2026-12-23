import { defineConfig } from "vitest/config";

// Integration tests need a real PostgreSQL. Each test file gets its own database through
// `createTestDatabase` from `@fairhour/db/testing`, so files can run in parallel.
export default defineConfig({
  test: {
    include: ["test/**/*.int.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
