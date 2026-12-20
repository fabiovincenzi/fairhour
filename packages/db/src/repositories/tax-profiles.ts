import { and, asc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { taxProfiles } from "../schema/tax-profiles.ts";
import { isJsonValue } from "@fairhour/tax-core";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type {
  ArchiveFields,
  AuditFields,
  Id,
  JsonObject,
  ListOptions,
  New,
  Page,
  Patch,
  WorkspaceContext,
} from "./context.ts";
import { ConstraintViolationError, toRepositoryError } from "./errors.ts";

/** A workspace tax profile: the installed pack id and the config validated by that pack. */
export interface TaxProfile extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly name: string;
  readonly packId: string;
  readonly country: string;
  readonly config: JsonObject;
  readonly isDefault: boolean;
}

const packIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,31}$/, 'Expected a pack id such as "it" or "generic"');
const countrySchema = z
  .string()
  .regex(/^[A-Z]{2}$/, "Expected an upper-case ISO 3166-1 country code");
const nameSchema = z.string().min(1).max(120);
const jsonObjectSchema = z.custom<JsonObject>(
  (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value) && isJsonValue(value),
  { error: "Expected a JSON object" },
);

/** Validation for creating a tax profile; `config` must already match the pack's schema. */
export const newTaxProfileSchema = z.object({
  name: nameSchema.default("Default"),
  packId: packIdSchema,
  country: countrySchema,
  config: jsonObjectSchema,
  isDefault: z.boolean().default(false),
});

/** Validation for an update; every field is optional but unknown keys are stripped. */
export const taxProfilePatchSchema = z.object({
  name: nameSchema.optional(),
  packId: packIdSchema.optional(),
  country: countrySchema.optional(),
  config: jsonObjectSchema.optional(),
  isDefault: z.boolean().optional(),
});

const taxProfileListOptionsSchema = z.object({
  limit: z.number().int().optional(),
  cursor: z.string().optional(),
  includeArchived: z.boolean().optional(),
});

type TaxProfileRow = typeof taxProfiles.$inferSelect;
type TaxProfilePatchInput = z.infer<typeof taxProfilePatchSchema>;

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const cursorSchema = z.object({ name: z.string(), id: z.uuid() });

async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    // Drizzle wraps driver failures in a query error; the Postgres error is its cause.
    let current: unknown = error;
    for (let depth = 0; depth < 5; depth += 1) {
      const mapped = toRepositoryError(current);
      if (mapped !== null) throw mapped;
      if (!(current instanceof Error)) break;
      current = current.cause;
    }
    throw error;
  }
}

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: { readonly name: string; readonly id: string }): string {
  return Buffer.from(JSON.stringify({ name: row.name, id: row.id }), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { readonly name: string; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

function toTaxProfile(row: TaxProfileRow): TaxProfile {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    packId: row.packId,
    country: row.country,
    config: jsonObjectSchema.parse(row.config),
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    archivedBy: row.archivedBy,
  };
}

function insertValues(
  value: z.infer<typeof newTaxProfileSchema>,
  ctx: WorkspaceContext,
): typeof taxProfiles.$inferInsert {
  return {
    workspaceId: ctx.workspaceId,
    name: value.name,
    packId: value.packId,
    country: value.country,
    config: value.config,
    isDefault: value.isDefault,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
}

function patchValues(patch: TaxProfilePatchInput): Partial<typeof taxProfiles.$inferInsert> {
  const values: Partial<typeof taxProfiles.$inferInsert> = {};
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.packId !== undefined) values.packId = patch.packId;
  if (patch.country !== undefined) values.country = patch.country;
  if (patch.config !== undefined) values.config = patch.config;
  if (patch.isDefault !== undefined) values.isDefault = patch.isDefault;
  return values;
}

function auditSnapshot(profile: TaxProfile): JsonObject {
  return {
    id: profile.id,
    packId: profile.packId,
    country: profile.country,
    isDefault: profile.isDefault,
    archivedAt: profile.archivedAt,
  };
}

function definedPatchKeys(value: object): string[] {
  const record = value as Record<string, unknown>;
  return Object.keys(record).filter((key) => record[key] !== undefined);
}

function archivedProfileError(id: Id): ConstraintViolationError {
  return new ConstraintViolationError({
    table: "tax_profiles",
    constraint: `tax_profiles_archived_cannot_be_default:${id}`,
  });
}

/** CRUD, archive, default selection and listing for the tax profiles of one workspace. */
export class TaxProfilesRepository extends WorkspaceRepository {
  async list(options: ListOptions = {}): Promise<Page<TaxProfile>> {
    const parsed = taxProfileListOptionsSchema.parse(options);
    const limit = pageLimit(parsed.limit);
    const conditions: SQL[] = [eq(taxProfiles.workspaceId, this.ctx.workspaceId)];

    if (parsed.includeArchived !== true) conditions.push(isNull(taxProfiles.archivedAt));

    if (parsed.cursor !== undefined) {
      const cursor = decodeCursor(parsed.cursor);
      conditions.push(
        sql`(lower(${taxProfiles.name}), ${taxProfiles.id}) > (lower(${cursor.name}), ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(taxProfiles)
      .where(and(...conditions))
      .orderBy(sql`lower(${taxProfiles.name}) asc`, asc(taxProfiles.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toTaxProfile(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<TaxProfile | null> {
    const [row] = await this.db
      .select()
      .from(taxProfiles)
      .where(this.tenantWhere(taxProfiles, z.uuid().parse(id)))
      .limit(1);
    return row === undefined ? null : toTaxProfile(row);
  }

  async getDefault(): Promise<TaxProfile | null> {
    const [row] = await this.db
      .select()
      .from(taxProfiles)
      .where(
        and(
          eq(taxProfiles.workspaceId, this.ctx.workspaceId),
          eq(taxProfiles.isDefault, true),
          isNull(taxProfiles.archivedAt),
        ),
      )
      .limit(1);
    return row === undefined ? null : toTaxProfile(row);
  }

  async create(input: New<TaxProfile>): Promise<TaxProfile> {
    const value = newTaxProfileSchema.parse(input);
    return guard(() =>
      this.db.transaction(async (tx) => {
        if (value.isDefault) await this.clearDefault(tx);
        const [created] = await tx
          .insert(taxProfiles)
          .values(insertValues(value, this.ctx))
          .returning();
        if (created === undefined) throw new Error("tax profiles insert returned no row");
        const profile = toTaxProfile(created);
        await writeAudit(tx, this.ctx, {
          action: "tax_profile.created",
          entityType: "tax_profile",
          entityId: profile.id,
          diff: { after: auditSnapshot(profile) },
        });
        return profile;
      }),
    );
  }

  async update(id: Id, patch: Patch<TaxProfile>): Promise<TaxProfile> {
    const parsedId = z.uuid().parse(id);
    const value = taxProfilePatchSchema.parse(patch);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(taxProfiles)
          .where(this.tenantWhere(taxProfiles, parsedId))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "tax profile", parsedId);
        if (value.isDefault === true) {
          if (existing.archivedAt !== null) throw archivedProfileError(parsedId);
          await this.clearDefault(tx);
        }

        const [updated] = await tx
          .update(taxProfiles)
          .set({ ...patchValues(value), updatedBy: this.ctx.userId })
          .where(this.tenantWhere(taxProfiles, parsedId))
          .returning();
        const after = toTaxProfile(this.requireRow(updated, "tax profile", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "tax_profile.updated",
          entityType: "tax_profile",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(toTaxProfile(existing)),
            after: auditSnapshot(after),
            changed: definedPatchKeys(value),
          },
        });
        return after;
      }),
    );
  }

  async setDefault(id: Id): Promise<TaxProfile> {
    const parsedId = z.uuid().parse(id);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(taxProfiles)
          .where(this.tenantWhere(taxProfiles, parsedId))
          .limit(1)
          .for("update");
        const existing = this.requireRow(row, "tax profile", parsedId);
        if (existing.archivedAt !== null) throw archivedProfileError(parsedId);

        await this.clearDefault(tx);
        const [updated] = await tx
          .update(taxProfiles)
          .set({ isDefault: true, updatedBy: this.ctx.userId })
          .where(this.tenantWhere(taxProfiles, parsedId))
          .returning();
        const after = toTaxProfile(this.requireRow(updated, "tax profile", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "tax_profile.updated",
          entityType: "tax_profile",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(toTaxProfile(existing)),
            after: auditSnapshot(after),
            changed: ["isDefault"],
          },
        });
        return after;
      }),
    );
  }

  async archive(id: Id): Promise<TaxProfile> {
    const parsedId = z.uuid().parse(id);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(taxProfiles)
          .where(this.tenantWhere(taxProfiles, parsedId))
          .for("update")
          .limit(1);
        const before = toTaxProfile(this.requireRow(existing, "tax profile", parsedId));
        const [updated] = await tx
          .update(taxProfiles)
          .set({
            archivedAt: new Date(),
            archivedBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(taxProfiles, parsedId))
          .returning();
        const after = toTaxProfile(this.requireRow(updated, "tax profile", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "tax_profile.archived",
          entityType: "tax_profile",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: ["archivedAt"],
          },
        });
        return after;
      }),
    );
  }

  async delete(id: Id): Promise<void> {
    const parsedId = z.uuid().parse(id);
    await guard(() =>
      this.db.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(taxProfiles)
          .where(this.tenantWhere(taxProfiles, parsedId))
          .returning();
        const before = toTaxProfile(this.requireRow(deleted, "tax profile", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "tax_profile.deleted",
          entityType: "tax_profile",
          entityId: parsedId,
          diff: { before: auditSnapshot(before) },
        });
      }),
    );
  }

  private async clearDefault(tx: Queryable): Promise<void> {
    const rows = await tx
      .select()
      .from(taxProfiles)
      .where(
        and(
          eq(taxProfiles.workspaceId, this.ctx.workspaceId),
          eq(taxProfiles.isDefault, true),
          isNull(taxProfiles.archivedAt),
        ),
      )
      .for("update");
    if (rows.length === 0) return;
    await tx
      .update(taxProfiles)
      .set({ isDefault: false, updatedBy: this.ctx.userId })
      .where(
        and(
          eq(taxProfiles.workspaceId, this.ctx.workspaceId),
          eq(taxProfiles.isDefault, true),
          isNull(taxProfiles.archivedAt),
        ),
      );
    for (const row of rows) {
      const before = toTaxProfile(row);
      const after: TaxProfile = { ...before, isDefault: false };
      await writeAudit(tx, this.ctx, {
        action: "tax_profile.updated",
        entityType: "tax_profile",
        entityId: row.id,
        diff: {
          before: auditSnapshot(before),
          after: auditSnapshot(after),
          changed: ["isDefault"],
        },
      });
    }
  }
}
