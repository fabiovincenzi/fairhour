import { sql } from "drizzle-orm";
import { index, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces.ts";
import { archiveColumns, auditColumns, primaryId, tenantKey } from "./_columns.ts";

export const tags = pgTable(
  "tags",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    name: text().notNull(),
    color: text(),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    unique("tags_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("tags_workspace_name_unique")
      .on(t.workspaceId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL`),
    index("tags_workspace_archived_name_idx").on(t.workspaceId, t.archivedAt, t.name),
  ],
);
