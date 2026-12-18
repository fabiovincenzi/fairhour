import {
  gdprExportDocumentSchema,
  GDPR_EXPORT_FORMAT,
  GDPR_EXPORT_VERSION,
  GDPR_INVOICE_RETENTION,
  type GdprCollectedData,
  type GdprExportDocument,
} from "./types";

export interface BuildGdprExportOptions {
  /** When the download was produced; the caller injects it so tests stay deterministic. */
  readonly generatedAt: Date;
}

/**
 * Build the versioned export document from a data snapshot. The document is validated before it
 * is returned, so a store that leaks an unserializable value or a malformed record fails loudly
 * instead of handing the user a broken download.
 */
export function buildGdprExportDocument(
  data: GdprCollectedData,
  options: BuildGdprExportOptions,
): GdprExportDocument {
  return gdprExportDocumentSchema.parse({
    format: GDPR_EXPORT_FORMAT,
    version: GDPR_EXPORT_VERSION,
    generatedAt: options.generatedAt.toISOString(),
    subject: data.account,
    workspaces: data.workspaces,
    retention: { invoices: GDPR_INVOICE_RETENTION },
  });
}
