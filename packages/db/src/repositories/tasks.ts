import { and, asc, eq, ilike, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { projects } from "../schema/projects.ts";
import { tasks } from "../schema/tasks.ts";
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
import { ReferencedRowError, toRepositoryError } from "./errors.ts";

/** A task of a project; tasks are ordered by `position` inside their project. */
export interface Task extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly projectId: Id;
  readonly name: string;
  readonly description: string | null;
  readonly estimateSeconds: bigint | null;
  readonly isBillable: boolean;
  readonly position: number;
}

export interface TaskListOptions extends ListOptions {
  readonly projectId?: Id;
  /** Matches the task name, case-insensitively. */
  readonly query?: string;
}

const namingSchema = z.string().min(1).max(120);
const nullableText = z.string().nullable();

const taskObjectSchema = z.object({
  projectId: z.uuid(),
  name: namingSchema,
  description: nullableText,
  estimateSeconds: z.bigint().nonnegative().nullable(),
  isBillable: z.boolean(),
  position: z.number().int(),
});

/** Validation for creating a task. */
export const newTaskSchema = taskObjectSchema;

/** Validation for an update; every field is optional but unknown keys are stripped. */
export const taskPatchSchema = taskObjectSchema.partial();

type TaskRow = typeof tasks.$inferSelect;
type TaskPatchInput = z.infer<typeof taskPatchSchema>;

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const cursorSchema = z.object({ position: z.number().int(), id: z.uuid() });
const reorderSchema = z.object({ projectId: z.uuid(), taskIds: z.array(z.uuid()) });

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

function encodeCursor(row: { readonly position: number; readonly id: string }): string {
  return Buffer.from(JSON.stringify({ position: row.position, id: row.id }), "utf8").toString(
    "base64url",
  );
}

function decodeCursor(cursor: string): { readonly position: number; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    estimateSeconds: row.estimateSeconds,
    isBillable: row.isBillable,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    archivedBy: row.archivedBy,
  };
}

function auditSnapshot(task: Task): JsonObject {
  return {
    id: task.id,
    projectId: task.projectId,
    estimateSeconds: task.estimateSeconds === null ? null : task.estimateSeconds.toString(),
    isBillable: task.isBillable,
    position: task.position,
    archivedAt: task.archivedAt,
  };
}

function definedPatchKeys(value: object): string[] {
  const record = value as Record<string, unknown>;
  return Object.keys(record).filter((key) => record[key] !== undefined);
}

function insertValues(value: New<Task>, ctx: WorkspaceContext): typeof tasks.$inferInsert {
  return {
    workspaceId: ctx.workspaceId,
    projectId: value.projectId,
    name: value.name,
    description: value.description,
    estimateSeconds: value.estimateSeconds,
    isBillable: value.isBillable,
    position: value.position,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
}

function patchValues(patch: TaskPatchInput): Partial<typeof tasks.$inferInsert> {
  const values: Partial<typeof tasks.$inferInsert> = {};
  if (patch.projectId !== undefined) values.projectId = patch.projectId;
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.description !== undefined) values.description = patch.description;
  if (patch.estimateSeconds !== undefined) values.estimateSeconds = patch.estimateSeconds;
  if (patch.isBillable !== undefined) values.isBillable = patch.isBillable;
  if (patch.position !== undefined) values.position = patch.position;
  return values;
}

/** CRUD, archive/restore, listing and ordering for the tasks of one workspace. */
export class TasksRepository extends WorkspaceRepository {
  async list(options: TaskListOptions = {}): Promise<Page<Task>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [eq(tasks.workspaceId, this.ctx.workspaceId)];

    if (options.includeArchived !== true) conditions.push(isNull(tasks.archivedAt));
    if (options.projectId !== undefined) conditions.push(eq(tasks.projectId, options.projectId));

    const query = options.query?.trim();
    if (query !== undefined && query !== "") {
      conditions.push(ilike(tasks.name, `%${query}%`));
    }

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(${tasks.position}, ${tasks.id}) > (${cursor.position}, ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(tasks)
      .where(and(...conditions))
      .orderBy(asc(tasks.position), asc(tasks.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toTask(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<Task | null> {
    const [row] = await this.db.select().from(tasks).where(this.tenantWhere(tasks, id)).limit(1);
    return row === undefined ? null : toTask(row);
  }

  async create(input: New<Task>): Promise<Task> {
    const value = newTaskSchema.parse(input);
    return guard(() =>
      this.db.transaction(async (tx) => {
        // Archived rows cannot be the target of new references (docs/design/data-model.md §4.2).
        const [project] = await tx
          .select({ archivedAt: projects.archivedAt })
          .from(projects)
          .where(this.tenantWhere(projects, value.projectId))
          .limit(1);
        if (project !== undefined && project.archivedAt !== null) {
          throw new ReferencedRowError({ entity: "project", id: value.projectId });
        }
        const [created] = await tx.insert(tasks).values(insertValues(value, this.ctx)).returning();
        if (created === undefined) throw new Error("tasks insert returned no row");
        const task = toTask(created);
        await writeAudit(tx, this.ctx, {
          action: "task.created",
          entityType: "task",
          entityId: task.id,
          diff: { after: auditSnapshot(task) },
        });
        return task;
      }),
    );
  }

  async update(id: Id, patch: Patch<Task>): Promise<Task> {
    const value = taskPatchSchema.parse(patch);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(tasks)
          .where(this.tenantWhere(tasks, id))
          .for("update")
          .limit(1);
        const before = toTask(this.requireRow(existing, "task", id));
        const [updated] = await tx
          .update(tasks)
          .set({ ...patchValues(value), updatedBy: this.ctx.userId })
          .where(this.tenantWhere(tasks, id))
          .returning();
        const after = toTask(this.requireRow(updated, "task", id));
        await writeAudit(tx, this.ctx, {
          action: "task.updated",
          entityType: "task",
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

  async archive(id: Id): Promise<Task> {
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(tasks)
          .where(this.tenantWhere(tasks, id))
          .for("update")
          .limit(1);
        const before = toTask(this.requireRow(existing, "task", id));
        const [updated] = await tx
          .update(tasks)
          .set({
            archivedAt: new Date(),
            archivedBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(tasks, id))
          .returning();
        const after = toTask(this.requireRow(updated, "task", id));
        await writeAudit(tx, this.ctx, {
          action: "task.archived",
          entityType: "task",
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

  async restore(id: Id): Promise<Task> {
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(tasks)
          .where(this.tenantWhere(tasks, id))
          .for("update")
          .limit(1);
        const before = toTask(this.requireRow(existing, "task", id));
        const [updated] = await tx
          .update(tasks)
          .set({ archivedAt: null, archivedBy: null, updatedBy: this.ctx.userId })
          .where(this.tenantWhere(tasks, id))
          .returning();
        const after = toTask(this.requireRow(updated, "task", id));
        await writeAudit(tx, this.ctx, {
          action: "task.restored",
          entityType: "task",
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
        const [deleted] = await tx.delete(tasks).where(this.tenantWhere(tasks, id)).returning();
        const before = toTask(this.requireRow(deleted, "task", id));
        await writeAudit(tx, this.ctx, {
          action: "task.deleted",
          entityType: "task",
          entityId: id,
          diff: { before: auditSnapshot(before) },
        });
      }),
    );
  }
  /** Persists a new order for the tasks of one project in a single transaction. */
  async reorder(projectId: Id, taskIds: readonly Id[]): Promise<readonly Task[]> {
    const input = reorderSchema.parse({ projectId, taskIds });
    return guard(async () =>
      this.db.transaction(async (tx) => {
        const ordered: Task[] = [];
        for (const [position, taskId] of input.taskIds.entries()) {
          const [existing] = await tx
            .select()
            .from(tasks)
            .where(
              and(
                eq(tasks.workspaceId, this.ctx.workspaceId),
                eq(tasks.projectId, input.projectId),
                eq(tasks.id, taskId),
              ),
            )
            .for("update")
            .limit(1);
          const before = toTask(this.requireRow(existing, "task", taskId));
          const [updated] = await tx
            .update(tasks)
            .set({ position, updatedBy: this.ctx.userId })
            .where(
              and(
                eq(tasks.workspaceId, this.ctx.workspaceId),
                eq(tasks.projectId, input.projectId),
                eq(tasks.id, taskId),
              ),
            )
            .returning();
          const after = toTask(this.requireRow(updated, "task", taskId));
          await writeAudit(tx, this.ctx, {
            action: "task.reordered",
            entityType: "task",
            entityId: taskId,
            diff: {
              before: auditSnapshot(before),
              after: auditSnapshot(after),
              changed: ["position"],
            },
          });
          ordered.push(after);
        }
        return ordered;
      }),
    );
  }
}
