import {
  assertCurrencyCode,
  decimal,
  decimalToString,
  isCurrencyCode,
  isDecimal,
  isMoney,
  money,
} from "@fairhour/money";
import type { Decimal, Money } from "@fairhour/money";
import { and, asc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { clients } from "../schema/clients.ts";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository } from "./base.ts";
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
import { toRepositoryError } from "./errors.ts";

/** How a client, project or task is priced; the database `CHECK` enforces the same set. */
export const billingModeSchema = z.enum(["hourly", "fixed", "day-rate"]);
export type BillingMode = z.infer<typeof billingModeSchema>;

/** Whether durations are rounded at all. */
export const roundingKindSchema = z.enum(["none", "step"]);
export type RoundingKind = z.infer<typeof roundingKindSchema>;

/** Direction of a step rounding. */
export const roundingDirectionSchema = z.enum(["up", "nearest", "down"]);
export type RoundingDirection = z.infer<typeof roundingDirectionSchema>;

/** Whether rounding applies to a single entry or to a whole invoice line. */
export const roundingScopeSchema = z.enum(["entry", "line"]);
export type RoundingScope = z.infer<typeof roundingScopeSchema>;

export const clientKindSchema = z.enum(["business", "individual", "public-administration"]);
export type ClientKind = z.infer<typeof clientKindSchema>;

/** A client of the workspace, with its invoicing defaults and archived state. */
export interface Client extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly name: string;
  readonly legalName: string | null;
  readonly kind: ClientKind;
  readonly country: string;
  readonly vatId: string | null;
  readonly taxCode: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly addressLine1: string | null;
  readonly addressLine2: string | null;
  readonly postalCode: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly pec: string | null;
  readonly sdiCode: string | null;
  readonly isWithholdingAgent: boolean;
  readonly currency: string;
  readonly billingMode: BillingMode;
  readonly fixedAmount: Money | null;
  readonly hoursPerDay: Decimal | null;
  readonly halfDayMaxHours: Decimal | null;
  readonly roundingKind: RoundingKind;
  readonly roundingMinutes: number | null;
  readonly roundingDirection: RoundingDirection | null;
  readonly roundingScope: RoundingScope;
  readonly paymentTermsDays: number;
  readonly notes: string | null;
}

export interface ClientListOptions extends ListOptions {
  /** Matches the name, legal name or email, case-insensitively. */
  readonly query?: string;
}

const currencySchema = z
  .string()
  .refine(isCurrencyCode, { error: "Expected a supported ISO 4217 currency code" });
const countrySchema = z
  .string()
  .regex(/^[A-Z]{2}$/, "Expected an upper-case ISO 3166-1 country code");
const namingSchema = z.string().min(1).max(120);
const decimalSchema = z.custom<Decimal>(isDecimal);
const moneySchema = z.custom<Money>(isMoney);
const nullableText = z.string().nullable();
const roundingMinutesSchema = z.union([z.literal(6), z.literal(15), z.literal(30)]).nullable();

const clientObjectSchema = z.object({
  name: namingSchema,
  legalName: nullableText,
  kind: clientKindSchema,
  country: countrySchema,
  vatId: nullableText,
  taxCode: nullableText,
  email: nullableText,
  phone: nullableText,
  addressLine1: nullableText,
  addressLine2: nullableText,
  postalCode: nullableText,
  city: nullableText,
  province: nullableText,
  pec: nullableText,
  sdiCode: nullableText,
  isWithholdingAgent: z.boolean(),
  currency: currencySchema,
  billingMode: billingModeSchema,
  fixedAmount: moneySchema.nullable(),
  hoursPerDay: decimalSchema.nullable(),
  halfDayMaxHours: decimalSchema.nullable(),
  roundingKind: roundingKindSchema,
  roundingMinutes: roundingMinutesSchema,
  roundingDirection: roundingDirectionSchema.nullable(),
  roundingScope: roundingScopeSchema,
  paymentTermsDays: z.number().int().min(0),
  notes: nullableText,
});

/**
 * Validation for creating a client. The billing mode, its required amount/hours and a step
 * rounding's minutes/direction are checked here as well as by the database.
 */
export const newClientSchema = clientObjectSchema.superRefine((value, ctx) => {
  if (value.billingMode === "fixed" && value.fixedAmount === null) {
    ctx.addIssue({
      code: "custom",
      message: "A fixed-price client requires a fixed amount",
      path: ["fixedAmount"],
    });
  }
  if (value.billingMode === "day-rate") {
    if (value.hoursPerDay === null) {
      ctx.addIssue({
        code: "custom",
        message: "A day-rate client requires hours per day",
        path: ["hoursPerDay"],
      });
    }
    if (value.halfDayMaxHours === null) {
      ctx.addIssue({
        code: "custom",
        message: "A day-rate client requires the half-day maximum hours",
        path: ["halfDayMaxHours"],
      });
    }
  }
  if (value.roundingKind === "step") {
    if (value.roundingMinutes === null) {
      ctx.addIssue({
        code: "custom",
        message: "Step rounding requires the rounding minutes",
        path: ["roundingMinutes"],
      });
    }
    if (value.roundingDirection === null) {
      ctx.addIssue({
        code: "custom",
        message: "Step rounding requires a rounding direction",
        path: ["roundingDirection"],
      });
    }
  }
});

/**
 * Validation for an update; every field is optional but unknown keys are stripped. Cross-field
 * invariants cannot be checked here because a partial patch does not see the stored row, so the
 * database `CHECK` constraints reject an invalid combination with `ConstraintViolationError`.
 */
export const clientPatchSchema = clientObjectSchema.partial();

type ClientRow = typeof clients.$inferSelect;
type ClientPatchInput = z.infer<typeof clientPatchSchema>;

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

function toClient(row: ClientRow): Client {
  const fixedAmount =
    row.fixedAmountMinor !== null && row.fixedAmountCurrency !== null
      ? money(row.fixedAmountMinor, assertCurrencyCode(row.fixedAmountCurrency))
      : null;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    legalName: row.legalName,
    kind: clientKindSchema.parse(row.kind),
    country: row.country,
    vatId: row.vatId,
    taxCode: row.taxCode,
    email: row.email,
    phone: row.phone,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    postalCode: row.postalCode,
    city: row.city,
    province: row.province,
    pec: row.pec,
    sdiCode: row.sdiCode,
    isWithholdingAgent: row.isWithholdingAgent,
    currency: row.currency,
    billingMode: billingModeSchema.parse(row.billingMode),
    fixedAmount,
    hoursPerDay: row.hoursPerDay === null ? null : decimal(row.hoursPerDay),
    halfDayMaxHours: row.halfDayMaxHours === null ? null : decimal(row.halfDayMaxHours),
    roundingKind: roundingKindSchema.parse(row.roundingKind),
    roundingMinutes: row.roundingMinutes,
    roundingDirection:
      row.roundingDirection === null ? null : roundingDirectionSchema.parse(row.roundingDirection),
    roundingScope: roundingScopeSchema.parse(row.roundingScope),
    paymentTermsDays: row.paymentTermsDays,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    archivedBy: row.archivedBy,
  };
}

function auditSnapshot(client: Client): JsonObject {
  return {
    id: client.id,
    kind: client.kind,
    country: client.country,
    currency: client.currency,
    billingMode: client.billingMode,
    fixedAmount:
      client.fixedAmount === null
        ? null
        : { amount: client.fixedAmount.amount.toString(), currency: client.fixedAmount.currency },
    hoursPerDay: client.hoursPerDay === null ? null : decimalToString(client.hoursPerDay),
    halfDayMaxHours:
      client.halfDayMaxHours === null ? null : decimalToString(client.halfDayMaxHours),
    isWithholdingAgent: client.isWithholdingAgent,
    roundingKind: client.roundingKind,
    roundingMinutes: client.roundingMinutes,
    roundingDirection: client.roundingDirection,
    roundingScope: client.roundingScope,
    paymentTermsDays: client.paymentTermsDays,
    archivedAt: client.archivedAt,
  };
}

function definedPatchKeys(value: Record<string, unknown>): string[] {
  return Object.keys(value).filter((key) => value[key] !== undefined);
}

function insertValues(value: New<Client>, ctx: WorkspaceContext): typeof clients.$inferInsert {
  return {
    workspaceId: ctx.workspaceId,
    name: value.name,
    legalName: value.legalName,
    kind: value.kind,
    country: value.country,
    vatId: value.vatId,
    taxCode: value.taxCode,
    email: value.email,
    phone: value.phone,
    addressLine1: value.addressLine1,
    addressLine2: value.addressLine2,
    postalCode: value.postalCode,
    city: value.city,
    province: value.province,
    pec: value.pec,
    sdiCode: value.sdiCode,
    isWithholdingAgent: value.isWithholdingAgent,
    currency: value.currency,
    billingMode: value.billingMode,
    fixedAmountMinor: value.fixedAmount?.amount ?? null,
    fixedAmountCurrency: value.fixedAmount?.currency ?? null,
    hoursPerDay: value.hoursPerDay === null ? null : decimalToString(value.hoursPerDay),
    halfDayMaxHours: value.halfDayMaxHours === null ? null : decimalToString(value.halfDayMaxHours),
    roundingKind: value.roundingKind,
    roundingMinutes: value.roundingMinutes,
    roundingDirection: value.roundingDirection,
    roundingScope: value.roundingScope,
    paymentTermsDays: value.paymentTermsDays,
    notes: value.notes,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
}

function patchValues(patch: ClientPatchInput): Partial<typeof clients.$inferInsert> {
  const values: Partial<typeof clients.$inferInsert> = {};
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.legalName !== undefined) values.legalName = patch.legalName;
  if (patch.kind !== undefined) values.kind = patch.kind;
  if (patch.country !== undefined) values.country = patch.country;
  if (patch.vatId !== undefined) values.vatId = patch.vatId;
  if (patch.taxCode !== undefined) values.taxCode = patch.taxCode;
  if (patch.email !== undefined) values.email = patch.email;
  if (patch.phone !== undefined) values.phone = patch.phone;
  if (patch.addressLine1 !== undefined) values.addressLine1 = patch.addressLine1;
  if (patch.addressLine2 !== undefined) values.addressLine2 = patch.addressLine2;
  if (patch.postalCode !== undefined) values.postalCode = patch.postalCode;
  if (patch.city !== undefined) values.city = patch.city;
  if (patch.province !== undefined) values.province = patch.province;
  if (patch.pec !== undefined) values.pec = patch.pec;
  if (patch.sdiCode !== undefined) values.sdiCode = patch.sdiCode;
  if (patch.isWithholdingAgent !== undefined) {
    values.isWithholdingAgent = patch.isWithholdingAgent;
  }
  if (patch.currency !== undefined) values.currency = patch.currency;
  if (patch.billingMode !== undefined) values.billingMode = patch.billingMode;
  if (patch.fixedAmount !== undefined) {
    values.fixedAmountMinor = patch.fixedAmount?.amount ?? null;
    values.fixedAmountCurrency = patch.fixedAmount?.currency ?? null;
  }
  if (patch.hoursPerDay !== undefined) {
    values.hoursPerDay = patch.hoursPerDay === null ? null : decimalToString(patch.hoursPerDay);
  }
  if (patch.halfDayMaxHours !== undefined) {
    values.halfDayMaxHours =
      patch.halfDayMaxHours === null ? null : decimalToString(patch.halfDayMaxHours);
  }
  if (patch.roundingKind !== undefined) values.roundingKind = patch.roundingKind;
  if (patch.roundingMinutes !== undefined) values.roundingMinutes = patch.roundingMinutes;
  if (patch.roundingDirection !== undefined) {
    values.roundingDirection = patch.roundingDirection;
  }
  if (patch.roundingScope !== undefined) values.roundingScope = patch.roundingScope;
  if (patch.paymentTermsDays !== undefined) values.paymentTermsDays = patch.paymentTermsDays;
  if (patch.notes !== undefined) values.notes = patch.notes;
  return values;
}

/** CRUD, archive/restore and listing for the clients of one workspace. */
export class ClientsRepository extends WorkspaceRepository {
  async list(options: ClientListOptions = {}): Promise<Page<Client>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [eq(clients.workspaceId, this.ctx.workspaceId)];

    if (options.includeArchived !== true) conditions.push(isNull(clients.archivedAt));

    const query = options.query?.trim();
    if (query !== undefined && query !== "") {
      const pattern = `%${query}%`;
      const search = or(
        ilike(clients.name, pattern),
        ilike(clients.legalName, pattern),
        ilike(clients.email, pattern),
      );
      if (search !== undefined) conditions.push(search);
    }

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(lower(${clients.name}), ${clients.id}) > (lower(${cursor.name}), ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(clients)
      .where(and(...conditions))
      .orderBy(sql`lower(${clients.name}) asc`, asc(clients.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toClient(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<Client | null> {
    const [row] = await this.db
      .select()
      .from(clients)
      .where(this.tenantWhere(clients, id))
      .limit(1);
    return row === undefined ? null : toClient(row);
  }

  async create(input: New<Client>): Promise<Client> {
    const value = newClientSchema.parse(input);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(clients)
          .values(insertValues(value, this.ctx))
          .returning();
        if (created === undefined) throw new Error("clients insert returned no row");
        const client = toClient(created);
        await writeAudit(tx, this.ctx, {
          action: "client.created",
          entityType: "client",
          entityId: client.id,
          diff: { after: auditSnapshot(client) },
        });
        return client;
      }),
    );
  }

  async update(id: Id, patch: Patch<Client>): Promise<Client> {
    const value = clientPatchSchema.parse(patch);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(clients)
          .where(this.tenantWhere(clients, id))
          .for("update")
          .limit(1);
        const before = toClient(this.requireRow(existing, "client", id));
        const [updated] = await tx
          .update(clients)
          .set({ ...patchValues(value), updatedBy: this.ctx.userId })
          .where(this.tenantWhere(clients, id))
          .returning();
        const after = toClient(this.requireRow(updated, "client", id));
        await writeAudit(tx, this.ctx, {
          action: "client.updated",
          entityType: "client",
          entityId: id,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: definedPatchKeys(value),
          },
        });
        return after;
      }),
    );
  }

  async archive(id: Id): Promise<Client> {
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(clients)
          .where(this.tenantWhere(clients, id))
          .for("update")
          .limit(1);
        const before = toClient(this.requireRow(existing, "client", id));
        const [updated] = await tx
          .update(clients)
          .set({
            archivedAt: new Date(),
            archivedBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(clients, id))
          .returning();
        const after = toClient(this.requireRow(updated, "client", id));
        await writeAudit(tx, this.ctx, {
          action: "client.archived",
          entityType: "client",
          entityId: id,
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

  async restore(id: Id): Promise<Client> {
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(clients)
          .where(this.tenantWhere(clients, id))
          .for("update")
          .limit(1);
        const before = toClient(this.requireRow(existing, "client", id));
        const [updated] = await tx
          .update(clients)
          .set({ archivedAt: null, archivedBy: null, updatedBy: this.ctx.userId })
          .where(this.tenantWhere(clients, id))
          .returning();
        const after = toClient(this.requireRow(updated, "client", id));
        await writeAudit(tx, this.ctx, {
          action: "client.restored",
          entityType: "client",
          entityId: id,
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
    await guard(() =>
      this.db.transaction(async (tx) => {
        const [deleted] = await tx.delete(clients).where(this.tenantWhere(clients, id)).returning();
        const before = toClient(this.requireRow(deleted, "client", id));
        await writeAudit(tx, this.ctx, {
          action: "client.deleted",
          entityType: "client",
          entityId: id,
          diff: { before: auditSnapshot(before) },
        });
      }),
    );
  }
}
