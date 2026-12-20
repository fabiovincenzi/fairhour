import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createDatabaseClient } from "../client.ts";
import { parseEnv } from "../env.ts";
import { seedDemoData } from "./seed.ts";

const entry = process.argv[1];
const isMain = entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href;

if (isMain) {
  const env = parseEnv();
  const client = createDatabaseClient(env);
  try {
    const summary = await seedDemoData(client.db);
    console.log(
      `Seeded ${summary.workspaces} demo workspaces (${summary.users} users, ` +
        `${summary.clients} clients, ${summary.projects} projects, ` +
        `${summary.timeEntries} time entries, ${summary.budgets} budgets, ` +
        `${summary.invoices} draft invoices)`,
    );
  } finally {
    await client.close();
  }
}
