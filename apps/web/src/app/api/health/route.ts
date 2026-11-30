import { createHealthHandler, registerGracefulShutdown } from "@fairhour/api";
import { createDatabaseClient, parseEnv, type DatabaseClient } from "@fairhour/db";

// A health probe must not be cached or evaluated at build time: it has to see the live database.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

let client: DatabaseClient | undefined;
let shutdownRegistered = false;

/**
 * The database client is created on the first probe, so a build without `DATABASE_URL` still
 * succeeds. It is closed by the graceful shutdown registered alongside it.
 */
function database(): DatabaseClient {
  client ??= createDatabaseClient(parseEnv());
  if (!shutdownRegistered) {
    shutdownRegistered = true;
    registerGracefulShutdown([
      {
        name: "database",
        run: async () => {
          await client?.close();
        },
      },
    ]);
  }
  return client;
}

export const GET = createHealthHandler([
  {
    name: "database",
    check: async () => {
      await database().sql.unsafe("select 1");
    },
  },
]);
