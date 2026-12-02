import { registerGracefulShutdown } from "@fairhour/api";
import { createDatabaseClient, parseEnv, type DatabaseClient } from "@fairhour/db";

let client: DatabaseClient | undefined;

/**
 * The process-wide database client, created on first use so a build without `DATABASE_URL` still
 * succeeds. A graceful shutdown closing it is registered with it.
 */
export function getDatabase(): DatabaseClient {
  if (client === undefined) {
    const created = createDatabaseClient(parseEnv());
    client = created;
    registerGracefulShutdown([{ name: "database", run: () => created.close() }]);
  }
  return client;
}
