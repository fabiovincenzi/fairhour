import { z } from "zod";

/** Identifies a Fairhour GDPR export, so a reader can tell it apart from other JSON files. */
export const GDPR_EXPORT_FORMAT = "fairhour.gdpr.export" as const;

/**
 * Version of the export document. Bump it for a breaking change to the shape; additive fields keep
 * the version. Readers must reject a version they do not know instead of guessing.
 */
export const GDPR_EXPORT_VERSION = 1 as const;

/** The word a caller must send to confirm an irreversible account deletion. */
export const GDPR_DELETE_CONFIRMATION = "DELETE" as const;

/**
 * How long issued and void invoices are kept, and why. The export repeats the policy so someone
 * reading a downloaded document knows which records outlive the account.
 */
export const GDPR_INVOICE_RETENTION =
  "Issued and void invoices, their lines and computation snapshots are kept for the period tax and accounting law requires (ten years in Italy) even after the account is deleted. They contain no account credentials or sessions.";

const workspaceRoleSchema = z.enum(["owner", "admin", "member", "viewer"]);
const localeSchema = z.enum(["en", "it"]);

/** The account itself; deliberately excludes passwords, tokens and provider secrets. */
export const gdprAccountSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    email: z.email().max(254),
    locale: z.string().min(1),
    timeZone: z.string().min(1),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export type GdprAccount = z.infer<typeof gdprAccountSchema>;

/** Workspace metadata, including the exporter's role in it. */
export const gdprWorkspaceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    role: workspaceRoleSchema,
    defaultCurrency: z.string().regex(/^[A-Z]{3}$/),
    defaultTimeZone: z.string().min(1),
    defaultLocale: localeSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();

export type GdprWorkspace = z.infer<typeof gdprWorkspaceSchema>;

/** A domain row as exported: its columns as JSON, never a live database object. */
export const gdprRecordSchema = z.record(z.string(), z.json());

export type GdprRecord = z.infer<typeof gdprRecordSchema>;

/**
 * One workspace and its records, keyed by collection (`clients`, `projects`, `timeEntries`,
 * `invoices`, …). Collections are arrays so an empty workspace is explicit rather than missing.
 */
export const gdprWorkspaceExportSchema = z
  .object({
    workspace: gdprWorkspaceSchema,
    records: z.record(z.string(), z.array(gdprRecordSchema)),
  })
  .strict();

export type GdprWorkspaceExport = z.infer<typeof gdprWorkspaceExportSchema>;

/** What a {@link GdprStore} reads for one user in one snapshot. */
export interface GdprCollectedData {
  readonly account: GdprAccount;
  readonly workspaces: readonly GdprWorkspaceExport[];
}

/**
 * The versioned document returned by the export endpoint. The version and format are literals, so
 * a caller can check them before trusting the rest.
 */
export const gdprExportDocumentSchema = z
  .object({
    format: z.literal(GDPR_EXPORT_FORMAT),
    version: z.literal(GDPR_EXPORT_VERSION),
    generatedAt: z.iso.datetime(),
    subject: gdprAccountSchema,
    workspaces: z.array(gdprWorkspaceExportSchema),
    retention: z
      .object({
        invoices: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type GdprExportDocument = z.infer<typeof gdprExportDocumentSchema>;

/** Input of the deletion mutation: a deliberate confirmation, never an implicit click. */
export const deleteAccountRequestSchema = z
  .object({
    confirmation: z.literal(GDPR_DELETE_CONFIRMATION, {
      error: `Type ${GDPR_DELETE_CONFIRMATION} to confirm account deletion`,
    }),
  })
  .strict();

export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;

/** Where and how a store replaces the user's personal data. */
export interface GdprEraseInput {
  /** When the erasure was requested; the store uses it for anonymized audit timestamps. */
  readonly at: Date;
  /** A unique address no person owns, replacing the account's email. */
  readonly replacementEmail: string;
}

/** What a store reports after erasing: when it happened and how many invoices it kept. */
export const gdprEraseResultSchema = z
  .object({
    anonymizedAt: z.iso.datetime(),
    invoicesRetained: z.number().int().nonnegative(),
  })
  .strict();

export type GdprEraseResult = z.infer<typeof gdprEraseResultSchema>;

/**
 * The data-layer operations the GDPR feature needs, implemented by `@fairhour/db` at the wiring
 * layer. Keeping it as a port lets the API own the export format and deletion policy without
 * reaching into tenant tables.
 */
export interface GdprStore {
  /** Everything about `userId`, or null when the account does not exist. */
  collect(userId: string): Promise<GdprCollectedData | null>;

  /**
   * Remove or anonymize the user's personal data in one transaction, then report the result. The
   * implementation must keep issued and void invoices (and their lines and snapshots) and must be
   * idempotent for an already-anonymized account. Returns null when the account does not exist.
   */
  erase(userId: string, input: GdprEraseInput): Promise<GdprEraseResult | null>;
}

/** What the deletion mutation returns. */
export interface GdprDeletionResult {
  readonly deleted: true;
  readonly anonymizedAt: string;
  readonly invoicesRetained: number;
  readonly retention: {
    readonly invoices: string;
  };
}
