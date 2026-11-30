import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { projects } from "./projects.ts";
import { workspaces } from "./workspaces.ts";
import { archiveColumns, auditColumns, parentKey, primaryId, tenantKey } from "./_columns.ts";

export const tasks = pgTable(
  "tasks",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: parentKey("project_id"),
    name: text().notNull(),
    description: text(),
    estimateSeconds: bigint("estimate_seconds", { mode: "bigint" }),
    isBillable: boolean("is_billable").notNull().default(true),
    position: integer().notNull().default(0),
    ...auditColumns(),
    ...archiveColumns(),
  },
  (t) => [
    foreignKey({
      name: "tasks_workspace_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    check(
      "tasks_estimate_seconds_valid",
      sql`${t.estimateSeconds} IS NULL OR ${t.estimateSeconds} >= 0`,
    ),
    unique("tasks_workspace_id_id_unique").on(t.workspaceId, t.id),
    unique("tasks_workspace_project_id_unique").on(t.workspaceId, t.projectId, t.id),
    uniqueIndex("tasks_workspace_project_name_unique")
      .on(t.workspaceId, t.projectId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL`),
    index("tasks_workspace_project_archived_position_idx").on(
      t.workspaceId,
      t.projectId,
      t.archivedAt,
      t.position,
    ),
  ],
);
