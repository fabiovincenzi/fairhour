import { createGdprService, type GdprService } from "@fairhour/api";
import { GdprDataStore } from "@fairhour/db";

import { getDatabase } from "@/lib/db";

let service: GdprService | undefined;

/**
 * The account-wide GDPR use cases backed by the database store. Created on first use so importing
 * the tRPC route needs no secrets or open database connection.
 */
export function getGdprService(): GdprService {
  service ??= createGdprService({ store: new GdprDataStore(getDatabase().db) });
  return service;
}
