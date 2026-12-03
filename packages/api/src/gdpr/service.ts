import { randomUUID } from "node:crypto";
import { buildGdprExportDocument } from "./export";
import {
  deleteAccountRequestSchema,
  gdprEraseResultSchema,
  GDPR_INVOICE_RETENTION,
  type DeleteAccountRequest,
  type GdprDeletionResult,
  type GdprExportDocument,
  type GdprStore,
} from "./types";

/** A unique, reserved `.example` address no person can receive mail at. */
function defaultReplacementEmail(): string {
  return `deleted+${randomUUID()}@invalid.example`;
}

export interface GdprServiceOptions {
  /** The data layer that reads and erases a user's records. */
  readonly store: GdprStore;
  /** Clock for the export timestamp and the erasure; defaults to the system clock. */
  readonly now?: () => Date;
  /** Replacement email for the anonymized account; injectable for deterministic tests. */
  readonly createReplacementEmail?: (userId: string) => string;
}

/** Account-wide GDPR operations; they only ever act on the signed-in user id. */
export interface GdprService {
  /** The user's full, versioned export, or null when the account no longer exists. */
  exportData(userId: string): Promise<GdprExportDocument | null>;

  /**
   * Delete or anonymize the user's personal data. Invoices that the law requires are retained;
   * returns null when the account does not exist.
   */
  deleteAccount(userId: string, request: DeleteAccountRequest): Promise<GdprDeletionResult | null>;
}

/** Wire the GDPR use cases to a store, a clock and an anonymized-email factory. */
export function createGdprService({
  store,
  now = () => new Date(),
  createReplacementEmail = defaultReplacementEmail,
}: GdprServiceOptions): GdprService {
  return {
    async exportData(userId) {
      const data = await store.collect(userId);
      if (data === null) return null;
      return buildGdprExportDocument(data, { generatedAt: now() });
    },

    async deleteAccount(userId, request) {
      deleteAccountRequestSchema.parse(request);

      const at = now();
      const erased = await store.erase(userId, {
        at,
        replacementEmail: createReplacementEmail(userId),
      });
      if (erased === null) return null;

      const result = gdprEraseResultSchema.parse(erased);
      return {
        deleted: true,
        anonymizedAt: result.anonymizedAt,
        invoicesRetained: result.invoicesRetained,
        retention: { invoices: GDPR_INVOICE_RETENTION },
      };
    },
  };
}
