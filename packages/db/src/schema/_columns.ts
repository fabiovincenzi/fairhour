import { sql } from "drizzle-orm";
import { bigint, char, numeric, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.ts";

/** `uuid PRIMARY KEY DEFAULT gen_random_uuid()`. */
export function primaryId() {
  return uuid().primaryKey().defaultRandom();
}

/** `workspace_id uuid NOT NULL`; each table adds its own foreign key to `workspaces`. */
export function tenantKey() {
  return uuid("workspace_id").notNull();
}

/** A required uuid reference to another tenant row. */
export function parentKey(name: string) {
  return uuid(name).notNull();
}

/** An optional uuid reference to another tenant row. */
export function optionalParentKey(name: string) {
  return uuid(name);
}

export function createdAt() {
  return timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
}

export function updatedAt() {
  return timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
}

export function timestamps() {
  return { createdAt: createdAt(), updatedAt: updatedAt() };
}

export function auditColumns() {
  return {
    ...timestamps(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
  };
}

export function archiveColumns() {
  return {
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedBy: text("archived_by").references(() => users.id, { onDelete: "set null" }),
  };
}

export function softDeleteColumns() {
  return {
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: text("deleted_by").references(() => users.id, { onDelete: "set null" }),
  };
}

export function minorUnits(name: string) {
  return bigint(name, { mode: "bigint" });
}

export function currencyCode(name = "currency") {
  return char(name, { length: 3 });
}

export function decimal(name: string, precision: number, scale: number) {
  return numeric(name, { precision, scale });
}

export function emptyJsonObject() {
  return sql`'{}'::jsonb`;
}

export function emptyTextArray() {
  return sql`'{}'::text[]`;
}
