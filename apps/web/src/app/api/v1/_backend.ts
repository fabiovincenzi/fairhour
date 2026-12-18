import {
  can,
  encodeCursor,
  decodeCursor,
  httpProblem,
  PROBLEM_TYPES,
  type ResourceStore,
  type RestBackend,
  type RestBackendContext,
} from "@fairhour/api";
import { epochSeconds } from "@fairhour/core";
import {
  ClientsRepository,
  ProjectsRepository,
  TasksRepository,
  forWorkspace,
  toRepositoryError,
  type Client,
  type ClientListOptions,
  type DatabaseClient,
  type New,
  type Patch,
  type Project,
  type ProjectListOptions,
  type Task,
  type TaskListOptions,
} from "@fairhour/db";

type Row = Record<string, unknown>;
type SqlParameter = string | number | boolean | bigint | Date | null;

const TIME_ENTRY_COLUMNS = `
  id,
  workspace_id as "workspaceId",
  user_id as "userId",
  project_id as "projectId",
  task_id as "taskId",
  description,
  started_at as "startedAt",
  ended_at as "endedAt",
  duration_seconds as "durationSeconds",
  billable,
  source,
  created_at as "createdAt",
  updated_at as "updatedAt",
  created_by as "createdBy",
  updated_by as "updatedBy",
  deleted_at as "deletedAt",
  deleted_by as "deletedBy"
`;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

interface TimeEntryListQuery {
  readonly limit?: number;
  readonly cursor?: string;
  readonly includeDeleted?: boolean;
  readonly from?: string;
  readonly to?: string;
  readonly userId?: string;
  readonly projectId?: string;
  readonly taskId?: string;
  readonly billable?: boolean;
}

interface TimeEntryWrite {
  readonly projectId?: string | null;
  readonly taskId?: string | null;
  readonly description?: string;
  readonly startedAt?: string;
  readonly endedAt?: string | null;
  readonly durationSeconds?: bigint;
  readonly billable?: boolean;
  readonly source?: string;
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function secondsBetween(startedAt: string, endedAt: string): bigint {
  const start = epochSeconds(startedAt);
  const end = epochSeconds(endedAt);
  return end > start ? end - start : 0n;
}

async function query(
  database: DatabaseClient,
  text: string,
  parameters: readonly SqlParameter[],
): Promise<readonly Row[]> {
  try {
    return await database.sql.unsafe(text, [...parameters]);
  } catch (error) {
    const mapped = toRepositoryError(error);
    throw mapped ?? error;
  }
}

export function createTimeEntryStore(
  context: RestBackendContext,
  database: DatabaseClient,
): ResourceStore {
  const { workspaceId, userId } = context;

  async function find(id: string): Promise<Row | undefined> {
    const rows = await query(
      database,
      `select ${TIME_ENTRY_COLUMNS} from time_entries
       where workspace_id = $1 and id = $2 and deleted_at is null`,
      [workspaceId, id],
    );
    return rows[0];
  }

  /** Members may only change their own entries; managing other people's needs `time:manage-others`. */
  function assertCanManage(row: Row): void {
    if (String(row.userId) !== userId && !can(context.role, "time:manage-others")) {
      throw httpProblem(403, PROBLEM_TYPES.forbidden, "You can only manage your own time entries");
    }
  }

  return {
    async list(input) {
      const options = (input ?? {}) as TimeEntryListQuery;
      const limit = Math.min(Math.max(Math.trunc(options.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
      const conditions = ["workspace_id = $1"];
      const parameters: SqlParameter[] = [workspaceId];

      if (options.includeDeleted !== true) conditions.push("deleted_at is null");
      if (options.from !== undefined) {
        parameters.push(options.from);
        conditions.push(`started_at >= $${parameters.length}::timestamptz`);
      }
      if (options.to !== undefined) {
        parameters.push(options.to);
        conditions.push(`started_at < $${parameters.length}::timestamptz`);
      }
      if (options.userId !== undefined) {
        parameters.push(options.userId);
        conditions.push(`user_id = $${parameters.length}`);
      }
      if (options.projectId !== undefined) {
        parameters.push(options.projectId);
        conditions.push(`project_id = $${parameters.length}::uuid`);
      }
      if (options.taskId !== undefined) {
        parameters.push(options.taskId);
        conditions.push(`task_id = $${parameters.length}::uuid`);
      }
      if (options.billable !== undefined) {
        parameters.push(options.billable);
        conditions.push(`billable = $${parameters.length}`);
      }
      if (options.cursor !== undefined) {
        let cursor: { readonly startedAt: string; readonly id: string };
        try {
          cursor = decodeCursor(options.cursor);
        } catch {
          throw httpProblem(400, PROBLEM_TYPES.badRequest, "Invalid cursor");
        }
        parameters.push(cursor.startedAt);
        const startedIndex = parameters.length;
        parameters.push(cursor.id);
        const idIndex = parameters.length;
        conditions.push(`(started_at, id) < ($${startedIndex}::timestamptz, $${idIndex}::uuid)`);
      }

      parameters.push(limit + 1);
      const rows = await query(
        database,
        `select ${TIME_ENTRY_COLUMNS} from time_entries
         where ${conditions.join(" and ")}
         order by started_at desc, id desc
         limit $${parameters.length}`,
        parameters,
      );

      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          hasMore && last !== undefined ? encodeCursor(iso(last.startedAt), String(last.id)) : null,
      };
    },

    get: async (id) => (await find(id)) ?? null,

    async create(input) {
      const value = input as TimeEntryWrite;
      const startedAt = value.startedAt ?? new Date().toISOString();
      const endedAt = value.endedAt ?? null;
      const duration =
        value.durationSeconds ?? (endedAt === null ? 0n : secondsBetween(startedAt, endedAt));
      const rows = await query(
        database,
        `insert into time_entries
           (workspace_id, user_id, project_id, task_id, description, started_at, ended_at,
            duration_seconds, billable, source, created_by, updated_by)
         values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8, $9, $10, $2, $2)
         returning ${TIME_ENTRY_COLUMNS}`,
        [
          workspaceId,
          userId,
          value.projectId ?? null,
          value.taskId ?? null,
          value.description ?? "",
          startedAt,
          endedAt,
          duration,
          value.billable ?? true,
          value.source ?? "api",
        ],
      );
      const row = rows[0];
      if (row === undefined) throw new Error("The time entry insert returned no row");
      return row;
    },

    async update(id, input) {
      const current = await find(id);
      if (current === undefined) return null;
      assertCanManage(current);
      const patch = input as TimeEntryWrite;
      const merged = { ...current, ...patch };
      const duration =
        patch.durationSeconds ??
        (merged.endedAt === null || merged.endedAt === undefined
          ? 0n
          : secondsBetween(iso(merged.startedAt), iso(merged.endedAt)));
      const rows = await query(
        database,
        `update time_entries set
           project_id = $3::uuid,
           task_id = $4::uuid,
           description = $5,
           started_at = $6::timestamptz,
           ended_at = $7::timestamptz,
           duration_seconds = $8,
           billable = $9,
           source = $10,
           updated_by = $2,
           updated_at = now()
         where workspace_id = $1 and id = $11 and deleted_at is null
         returning ${TIME_ENTRY_COLUMNS}`,
        [
          workspaceId,
          userId,
          merged.projectId ?? null,
          merged.taskId ?? null,
          merged.description ?? "",
          iso(merged.startedAt),
          merged.endedAt === null || merged.endedAt === undefined ? null : iso(merged.endedAt),
          duration,
          merged.billable ?? true,
          merged.source ?? "api",
          id,
        ],
      );
      return rows[0] ?? null;
    },

    async delete(id) {
      const current = await find(id);
      if (current === undefined) return false;
      assertCanManage(current);
      const rows = await query(
        database,
        `update time_entries set deleted_at = now(), deleted_by = $3, updated_by = $3,
           updated_at = now()
         where workspace_id = $1 and id = $2 and deleted_at is null
         returning id`,
        [workspaceId, id, userId],
      );
      return rows.length > 0;
    },
  };
}

/**
 * Build the workspace-scoped data backend for one public API request. Clients, projects and tasks
 * use the shared repositories; time entries use the same table with the same tenant key until
 * their repository lands (DATA-014), so no query can cross the workspace boundary.
 */
export function createRestBackend(
  context: RestBackendContext,
  database: DatabaseClient,
): RestBackend {
  const scope = forWorkspace(database.db, {
    workspaceId: context.workspaceId,
    userId: context.userId,
    membershipId: context.membershipId,
    role: context.role,
  });

  const clients = scope.repository(ClientsRepository);
  const projects = scope.repository(ProjectsRepository);
  const tasks = scope.repository(TasksRepository);

  return {
    clients: {
      list: (query) => clients.list(query as ClientListOptions),
      get: (id) => clients.get(id),
      create: (input) => clients.create(input as New<Client>),
      update: (id, patch) => clients.update(id, patch as Patch<Client>),
      delete: async (id) => {
        await clients.delete(id);
        return true;
      },
    },
    projects: {
      list: (query) => projects.list(query as ProjectListOptions),
      get: (id) => projects.get(id),
      create: (input) => projects.create(input as New<Project>),
      update: (id, patch) => projects.update(id, patch as Patch<Project>),
      delete: async (id) => {
        await projects.delete(id);
        return true;
      },
    },
    tasks: {
      list: (query) => tasks.list(query as TaskListOptions),
      get: (id) => tasks.get(id),
      create: (input) => tasks.create(input as New<Task>),
      update: (id, patch) => tasks.update(id, patch as Patch<Task>),
      delete: async (id) => {
        await tasks.delete(id);
        return true;
      },
    },
    timeEntries: createTimeEntryStore(context, database),
  };
}
