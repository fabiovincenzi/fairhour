import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createDatabaseClient } from "../../client.ts";
import { parseEnv } from "../../env.ts";
import { resetDemoData } from "./reset.ts";

const entry = process.argv[1];
const isMain = entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href;

if (isMain) {
  const env = parseEnv();
  const client = createDatabaseClient(env);
  try {
    const summary = await resetDemoData(client.db, process.env);
    process.stdout.write(
      `Reset demo database: ${summary.workspaces} workspaces (${summary.users} users, ` +
        `${summary.clients} clients, ${summary.projects} projects, ` +
        `${summary.timeEntries} time entries, ${summary.budgets} budgets, ` +
        `${summary.invoices} draft invoices)\n`,
    );
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
