import { asc, count, eq, or } from "drizzle-orm";
import { z } from "zod";
import {
  accounts,
  apiTokens,
  auditLog,
  budgets,
  clients,
  expenses,
  invoiceLineEntries,
  invoiceLines,
  invoices,
  memberships,
  passkeys,
  projects,
  rates,
  sessions,
  shareLinks,
  tags,
  tasks,
  taxProfiles,
  timeEntries,
  users,
  verifications,
  webhooks,
  workspaceInvitations,
  workspaces,
} from "../schema/index.ts";
import type { Queryable } from "./base.ts";
import { workspaceRoleSchema } from "./context.ts";
import { guardQuery } from "./guard.ts";

/** A value that can be written to the export document as JSON. */
type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;

/** A JSON object whose values are themselves JSON-safe. */
interface JsonObject {
  [key: string]: JsonValue;
}

/** One exported database row: column names and JSON-safe values, never a live database object. */
export type GdprJsonRecord = Record<string, JsonValue>;

const localeSchema = z.enum(["en", "it"]).catch("en");

/** The neutral name an anonymized account gets; it is not personal data. */
export const GDPR_DELETED_USER_NAME = "Deleted user";

export interface GdprAccountData {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly locale: "en" | "it";
  readonly timeZone: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GdprWorkspaceData {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly role: "owner" | "admin" | "member" | "viewer";
  readonly defaultCurrency: string;
  readonly defaultTimeZone: string;
  readonly defaultLocale: "en" | "it";
  readonly createdAt: string;
}

export interface GdprWorkspaceExportData {
  readonly workspace: GdprWorkspaceData;
  readonly records: Record<string, GdprJsonRecord[]>;
}

export interface GdprCollectedData {
  readonly account: GdprAccountData;
  readonly workspaces: readonly GdprWorkspaceExportData[];
}

export interface GdprEraseInput {
  readonly at: Date;
  readonly replacementEmail: string;
}

export interface GdprEraseResult {
  readonly anonymizedAt: string;
  readonly invoicesRetained: number;
}

/**
 * Convert a Drizzle row into the JSON-safe form the export stores: timestamps become UTC ISO
 * strings and `bigint` minor units become decimal strings, so no money value passes through a
 * JavaScript `number`.
 */
export function toGdprRecord(row: object): GdprJsonRecord {
  const record: GdprJsonRecord = {};
  for (const [key, value] of Object.entries(row)) {
    record[key] = toJsonValue(value);
  }
  return record;
}

function toJsonValue(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toJsonValue);
  if (typeof value === "object") {
    const object: JsonObject = {};
    for (const [key, nested] of Object.entries(value)) {
      object[key] = toJsonValue(nested);
    }
    return object;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  throw new Error(`Cannot export a ${typeof value} value`);
}

function toAccount(row: typeof users.$inferSelect): GdprAccountData {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    locale: localeSchema.parse(row.locale),
    timeZone: row.time_zone,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toWorkspace(row: typeof workspaces.$inferSelect, role: string): GdprWorkspaceData {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    role: workspaceRoleSchema.parse(role),
    defaultCurrency: row.defaultCurrency,
    defaultTimeZone: row.defaultTimeZone,
    defaultLocale: localeSchema.parse(row.defaultLocale),
    createdAt: row.createdAt.toISOString(),
  };
}

/** True once the account has already been replaced with neutral, non-deliverable values. */
function isAnonymized(row: typeof users.$inferSelect): boolean {
  return row.name === GDPR_DELETED_USER_NAME && row.email.endsWith("@invalid.example");
}

/**
 * The `GdprStore` port implemented against PostgreSQL. `collect` reads the account, its
 * workspaces and the business records in them in one snapshot; `erase` anonymizes the account
 * and removes its sessions, sign-in accounts, memberships, tokens and share links in one
 * transaction, while leaving the workspace's invoice records intact.
 */
export class GdprDataStore {
  readonly #db: Queryable;

  constructor(db: Queryable) {
    this.#db = db;
  }

  async collect(userId: string): Promise<GdprCollectedData | null> {
    return this.#db.transaction(
      async (tx) => {
        const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
        if (user === undefined) return null;

        const rows = await tx
          .select({ workspace: workspaces, role: memberships.role })
          .from(memberships)
          .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
          .where(eq(memberships.userId, userId))
          .orderBy(asc(workspaces.createdAt), asc(workspaces.id));

        const exported: GdprWorkspaceExportData[] = [];
        for (const row of rows) {
          const workspaceId = row.workspace.id;
          const records = {
            clients: await this.#rows(tx, "clients", workspaceId),
            projects: await this.#rows(tx, "projects", workspaceId),
            tasks: await this.#rows(tx, "tasks", workspaceId),
            tags: await this.#rows(tx, "tags", workspaceId),
            timeEntries: await this.#rows(tx, "timeEntries", workspaceId),
            rates: await this.#rows(tx, "rates", workspaceId),
            budgets: await this.#rows(tx, "budgets", workspaceId),
            expenses: await this.#rows(tx, "expenses", workspaceId),
            taxProfiles: await this.#rows(tx, "taxProfiles", workspaceId),
            invoices: await this.#rows(tx, "invoices", workspaceId),
            invoiceLines: await this.#rows(tx, "invoiceLines", workspaceId),
            invoiceLineEntries: await this.#rows(tx, "invoiceLineEntries", workspaceId),
          };
          exported.push({
            workspace: toWorkspace(row.workspace, row.role),
            records,
          });
        }

        return { account: toAccount(user), workspaces: exported };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  async #rows(
    tx: Queryable,
    collection:
      | "clients"
      | "projects"
      | "tasks"
      | "tags"
      | "timeEntries"
      | "rates"
      | "budgets"
      | "expenses"
      | "taxProfiles"
      | "invoices"
      | "invoiceLines"
      | "invoiceLineEntries",
    workspaceId: string,
  ): Promise<GdprJsonRecord[]> {
    switch (collection) {
      case "clients": {
        const rows = await tx
          .select()
          .from(clients)
          .where(eq(clients.workspaceId, workspaceId))
          .orderBy(asc(clients.createdAt), asc(clients.id));
        return rows.map(toGdprRecord);
      }
      case "projects": {
        const rows = await tx
          .select()
          .from(projects)
          .where(eq(projects.workspaceId, workspaceId))
          .orderBy(asc(projects.createdAt), asc(projects.id));
        return rows.map(toGdprRecord);
      }
      case "tasks": {
        const rows = await tx
          .select()
          .from(tasks)
          .where(eq(tasks.workspaceId, workspaceId))
          .orderBy(asc(tasks.createdAt), asc(tasks.id));
        return rows.map(toGdprRecord);
      }
      case "tags": {
        const rows = await tx
          .select()
          .from(tags)
          .where(eq(tags.workspaceId, workspaceId))
          .orderBy(asc(tags.createdAt), asc(tags.id));
        return rows.map(toGdprRecord);
      }
      case "timeEntries": {
        const rows = await tx
          .select()
          .from(timeEntries)
          .where(eq(timeEntries.workspaceId, workspaceId))
          .orderBy(asc(timeEntries.createdAt), asc(timeEntries.id));
        return rows.map(toGdprRecord);
      }
      case "rates": {
        const rows = await tx
          .select()
          .from(rates)
          .where(eq(rates.workspaceId, workspaceId))
          .orderBy(asc(rates.createdAt), asc(rates.id));
        return rows.map(toGdprRecord);
      }
      case "budgets": {
        const rows = await tx
          .select()
          .from(budgets)
          .where(eq(budgets.workspaceId, workspaceId))
          .orderBy(asc(budgets.createdAt), asc(budgets.id));
        return rows.map(toGdprRecord);
      }
      case "expenses": {
        const rows = await tx
          .select()
          .from(expenses)
          .where(eq(expenses.workspaceId, workspaceId))
          .orderBy(asc(expenses.createdAt), asc(expenses.id));
        return rows.map(toGdprRecord);
      }
      case "taxProfiles": {
        const rows = await tx
          .select()
          .from(taxProfiles)
          .where(eq(taxProfiles.workspaceId, workspaceId))
          .orderBy(asc(taxProfiles.createdAt), asc(taxProfiles.id));
        return rows.map(toGdprRecord);
      }
      case "invoices": {
        const rows = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.workspaceId, workspaceId))
          .orderBy(asc(invoices.createdAt), asc(invoices.id));
        return rows.map(toGdprRecord);
      }
      case "invoiceLines": {
        const rows = await tx
          .select()
          .from(invoiceLines)
          .where(eq(invoiceLines.workspaceId, workspaceId))
          .orderBy(asc(invoiceLines.createdAt), asc(invoiceLines.id));
        return rows.map(toGdprRecord);
      }
      case "invoiceLineEntries": {
        const rows = await tx
          .select()
          .from(invoiceLineEntries)
          .where(eq(invoiceLineEntries.workspaceId, workspaceId))
          .orderBy(
            asc(invoiceLineEntries.createdAt),
            asc(invoiceLineEntries.invoiceLineId),
            asc(invoiceLineEntries.timeEntryId),
          );
        return rows.map(toGdprRecord);
      }
    }
  }

  async erase(userId: string, input: GdprEraseInput): Promise<GdprEraseResult | null> {
    return guardQuery(() =>
      this.#db.transaction(async (tx) => {
        const [user] = await tx
          .select()
          .from(users)
          .where(eq(users.id, userId))
          .for("update")
          .limit(1);
        if (user === undefined) return null;

        // Invoices outlive the account, so count the ones the user created, issued or voided.
        // The invoice rows themselves are never updated or deleted by this method.
        const [retained] = await tx
          .select({ value: count() })
          .from(invoices)
          .where(
            or(
              eq(invoices.createdBy, userId),
              eq(invoices.updatedBy, userId),
              eq(invoices.issuedBy, userId),
              eq(invoices.voidedBy, userId),
            ),
          );

        await tx.delete(sessions).where(eq(sessions.user_id, userId));
        await tx.delete(accounts).where(eq(accounts.user_id, userId));
        await tx.delete(passkeys).where(eq(passkeys.user_id, userId));
        await tx.delete(verifications).where(eq(verifications.identifier, user.email));
        await tx.delete(apiTokens).where(eq(apiTokens.userId, userId));
        await tx.delete(shareLinks).where(eq(shareLinks.createdBy, userId));
        await tx
          .update(workspaceInvitations)
          .set({ invitedBy: null })
          .where(eq(workspaceInvitations.invitedBy, userId));
        await tx
          .update(workspaceInvitations)
          .set({ email: input.replacementEmail, revokedAt: input.at })
          .where(eq(workspaceInvitations.email, user.email));
        await tx
          .update(expenses)
          .set({ description: "", notes: null })
          .where(or(eq(expenses.createdBy, userId), eq(expenses.updatedBy, userId)));
        await tx
          .update(timeEntries)
          .set({
            description: "",
            deletedAt: input.at,
            deletedBy: null,
            createdBy: null,
            updatedBy: null,
          })
          .where(eq(timeEntries.userId, userId));

        // Detach the user from the workspace records they authored, edited, archived or deleted.
        // Invoices and their lines are immutable legal records, so they are never updated here;
        // after the account is anonymized they reference only a pseudonymous id, not a person.
        for (const update of [
          tx
            .update(budgets)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(budgets.createdBy, userId),
                eq(budgets.updatedBy, userId),
                eq(budgets.archivedBy, userId),
              ),
            ),
          tx
            .update(clients)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(clients.createdBy, userId),
                eq(clients.updatedBy, userId),
                eq(clients.archivedBy, userId),
              ),
            ),
          tx
            .update(expenses)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(expenses.createdBy, userId),
                eq(expenses.updatedBy, userId),
                eq(expenses.archivedBy, userId),
              ),
            ),
          tx
            .update(projects)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(projects.createdBy, userId),
                eq(projects.updatedBy, userId),
                eq(projects.archivedBy, userId),
              ),
            ),
          tx
            .update(rates)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(rates.createdBy, userId),
                eq(rates.updatedBy, userId),
                eq(rates.archivedBy, userId),
              ),
            ),
          tx
            .update(tags)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(tags.createdBy, userId),
                eq(tags.updatedBy, userId),
                eq(tags.archivedBy, userId),
              ),
            ),
          tx
            .update(tasks)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(tasks.createdBy, userId),
                eq(tasks.updatedBy, userId),
                eq(tasks.archivedBy, userId),
              ),
            ),
          tx
            .update(taxProfiles)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(taxProfiles.createdBy, userId),
                eq(taxProfiles.updatedBy, userId),
                eq(taxProfiles.archivedBy, userId),
              ),
            ),
          tx
            .update(webhooks)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(webhooks.createdBy, userId),
                eq(webhooks.updatedBy, userId),
                eq(webhooks.archivedBy, userId),
              ),
            ),
          tx
            .update(workspaces)
            .set({ createdBy: null, updatedBy: null, archivedBy: null })
            .where(
              or(
                eq(workspaces.createdBy, userId),
                eq(workspaces.updatedBy, userId),
                eq(workspaces.archivedBy, userId),
              ),
            ),
          tx
            .update(timeEntries)
            .set({ createdBy: null, updatedBy: null, deletedBy: null })
            .where(
              or(
                eq(timeEntries.createdBy, userId),
                eq(timeEntries.updatedBy, userId),
                eq(timeEntries.deletedBy, userId),
              ),
            ),
          tx
            .update(workspaceInvitations)
            .set({ createdBy: null, updatedBy: null })
            .where(
              or(
                eq(workspaceInvitations.createdBy, userId),
                eq(workspaceInvitations.updatedBy, userId),
              ),
            ),
        ]) {
          await update;
        }

        await tx
          .update(auditLog)
          .set({ actorUserId: null })
          .where(eq(auditLog.actorUserId, userId));
        await tx.delete(memberships).where(eq(memberships.userId, userId));

        if (!isAnonymized(user)) {
          await tx
            .update(users)
            .set({
              name: GDPR_DELETED_USER_NAME,
              email: input.replacementEmail,
              email_verified: false,
              image: null,
              updated_at: input.at,
            })
            .where(eq(users.id, userId));
        }

        return {
          anonymizedAt: input.at.toISOString(),
          invoicesRetained: retained?.value ?? 0,
        };
      }),
    );
  }
}
