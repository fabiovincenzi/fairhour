import { defineConfig } from "drizzle-kit";

// `drizzle-kit generate` does not need a database. Reading the URL lazily keeps generation working
// without a `.env`, while `drizzle-kit migrate`/`push` can still use it when it is set.
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  ...(databaseUrl === undefined ? {} : { dbCredentials: { url: databaseUrl } }),
  strict: true,
  verbose: true,
});
