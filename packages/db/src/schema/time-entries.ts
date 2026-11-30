import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { projects } from "./projects.ts";
import { tags } from "./tags.ts";
import { tasks } from "./tasks.ts";
import { workspaces } from "./workspaces.ts";
import {
  auditColumns,
  createdAt,
  optionalParentKey,
  parentKey,
  primaryId,
  softDeleteColumns,
  tenantKey,
} from "./_columns.ts";

export const timeEntries = pgTable(
  "time_entries",
  {
    id: primaryId(),
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    projectId: optionalParentKey("project_id"),
    taskId: optionalParentKey("task_id"),
    description: text().notNull().default(""),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSeconds: bigint("duration_seconds", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    billable: boolean().notNull().default(true),
    source: text().notNull().default("web"),
    ...auditColumns(),
    ...softDeleteColumns(),
  },
  (t) => [
    foreignKey({
      name: "time_entries_workspace_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "time_entries_workspace_project_task_fk",
      columns: [t.workspaceId, t.projectId, t.taskId],
      foreignColumns: [tasks.workspaceId, tasks.projectId, tasks.id],
    }).onDelete("restrict"),
    check(
      "time_entries_ended_after_started",
      sql`${t.endedAt} IS NULL OR ${t.endedAt} > ${t.startedAt}`,
    ),
    check(
      "time_entries_task_requires_project",
      sql`${t.taskId} IS NULL OR ${t.projectId} IS NOT NULL`,
    ),
    check("time_entries_duration_valid", sql`${t.durationSeconds} >= 0`),
    check("time_entries_source_valid", sql`${t.source} IN ('web', 'desktop', 'api', 'import')`),
    unique("time_entries_workspace_id_id_unique").on(t.workspaceId, t.id),
    uniqueIndex("time_entries_one_running_per_user")
      .on(t.userId)
      .where(sql`${t.endedAt} IS NULL AND ${t.deletedAt} IS NULL`),
    index("time_entries_workspace_user_started_idx")
      .on(t.workspaceId, t.userId, t.startedAt.desc())
      .where(sql`${t.deletedAt} IS NULL`),
    index("time_entries_workspace_project_started_idx")
      .on(t.workspaceId, t.projectId, t.startedAt.desc())
      .where(sql`${t.deletedAt} IS NULL`),
    index("time_entries_workspace_task_started_idx")
      .on(t.workspaceId, t.taskId, t.startedAt.desc())
      .where(sql`${t.deletedAt} IS NULL`),
    index("time_entries_workspace_started_idx")
      .on(t.workspaceId, t.startedAt.desc())
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);

export const timeEntryTags = pgTable(
  "time_entry_tags",
  {
    workspaceId: tenantKey().references(() => workspaces.id, { onDelete: "cascade" }),
    timeEntryId: parentKey("time_entry_id"),
    tagId: parentKey("tag_id"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.timeEntryId, t.tagId] }),
    foreignKey({
      name: "time_entry_tags_workspace_time_entry_fk",
      columns: [t.workspaceId, t.timeEntryId],
      foreignColumns: [timeEntries.workspaceId, timeEntries.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "time_entry_tags_workspace_tag_fk",
      columns: [t.workspaceId, t.tagId],
      foreignColumns: [tags.workspaceId, tags.id],
    }).onDelete("restrict"),
    index("time_entry_tags_workspace_tag_idx").on(t.workspaceId, t.tagId),
  ],
);
