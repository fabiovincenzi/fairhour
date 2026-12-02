import { createHealthHandler } from "@fairhour/api";

import { getDatabase } from "@/lib/db";

// A health probe must not be cached or evaluated at build time: it has to see the live database.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = createHealthHandler([
  {
    name: "database",
    check: async () => {
      await getDatabase().sql.unsafe("select 1");
    },
  },
]);
