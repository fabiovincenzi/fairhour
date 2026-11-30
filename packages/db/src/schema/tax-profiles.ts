import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces.ts";
import { archiveColumns, auditColumns, emptyJsonObject, primaryId, tenantKey } from "./_columns.ts";

export const taxProfiles = pgTable(
  "tax_profiles",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    name: text().notNull().default("Default"),
    packId: text("pack_id").notNull(),
    country: char({ length: 2 }).notNull(),
    config: jsonb().notNull().default(emptyJsonObject()),
    isDefault: boolean("is_default").notNull().default(false),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    check("tax_profiles_pack_id_format", sql`${t.packId} ~ '^[a-z][a-z0-9-]{0,31}$'`),
    check("tax_profiles_config_object", sql`jsonb_typeof(${t.config}) = 'object'`),
    check("tax_profiles_country_format", sql`${t.country} ~ '^[A-Z]{2}$'`),
    unique("tax_profiles_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("tax_profiles_workspace_default_unique")
      .on(t.workspaceId)
      .where(sql`${t.isDefault} AND ${t.archivedAt} IS NULL`),
    uniqueIndex("tax_profiles_workspace_name_unique")
      .on(t.workspaceId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL`),
    index("tax_profiles_workspace_archived_idx").on(t.workspaceId, t.archivedAt),
  ],
);
