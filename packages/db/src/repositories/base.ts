import { eq, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgDatabase } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import { assertWorkspaceContext, type Id, type WorkspaceContext } from "./context.ts";
import { NotFoundError } from "./errors.ts";

/**
 * A database or one of its transactions. Both expose the same Drizzle query builders, so a
 * repository works unchanged inside `WorkspaceScope.transaction`.
 */
export type Queryable = PgDatabase<PostgresJsQueryResultHKT>;

/** Every tenant table has `workspace_id` and `id`; those two columns scope all repository queries. */
export interface TenantTable {
  readonly workspaceId: AnyPgColumn;
  readonly id: AnyPgColumn;
}

/** How a repository is created: always with an explicit workspace context. */
export type RepositoryConstructor<R> = new (db: Queryable, ctx: WorkspaceContext) => R;

/**
 * Base class of every aggregate repository. The context is validated once, in the constructor,
 * and the database handle stays protected: callers cannot reach a table without scoping it to
 * `ctx.workspaceId`.
 */
export abstract class WorkspaceRepository {
  readonly ctx: WorkspaceContext;
  protected readonly db: Queryable;

  constructor(db: Queryable, ctx: WorkspaceContext) {
    this.db = db;
    this.ctx = assertWorkspaceContext(ctx);
  }

  /** `workspace_id = ctx.workspaceId AND id = id`; never a bare id lookup. */
  protected tenantWhere(table: TenantTable, id: Id): SQL {
    return sql.join([eq(table.workspaceId, this.ctx.workspaceId), eq(table.id, id)], sql` and `);
  }

  /** Return a row or throw the typed `NotFoundError` for missing and cross-workspace rows. */
  protected requireRow<T>(row: T | undefined, entity: string, id: Id): T {
    if (row === undefined) throw new NotFoundError(entity, id);
    return row;
  }
}

/**
 * Repositories bound to one workspace. `transaction` hands the callback a scope on the same
 * transaction, so every repository it creates keeps the same context and sees uncommitted writes.
 */
export interface WorkspaceScope {
  readonly ctx: WorkspaceContext;

  transaction<T>(fn: (scope: WorkspaceScope) => Promise<T>): Promise<T>;

  /** Create an aggregate repository bound to this scope. */
  repository<R>(create: RepositoryConstructor<R>): R;
}

class BoundWorkspaceScope implements WorkspaceScope {
  readonly ctx: WorkspaceContext;
  readonly #db: Queryable;

  constructor(db: Queryable, ctx: WorkspaceContext) {
    this.#db = db;
    this.ctx = assertWorkspaceContext(ctx);
  }

  async transaction<T>(fn: (scope: WorkspaceScope) => Promise<T>): Promise<T> {
    return this.#db.transaction((tx) => fn(new BoundWorkspaceScope(tx, this.ctx)));
  }

  repository<R>(create: RepositoryConstructor<R>): R {
    return new create(this.#db, this.ctx);
  }
}

/**
 * The supported way to obtain workspace repositories. The database handle is not exposed: callers
 * can create repositories and run transactions, but cannot query a table directly.
 */
export function forWorkspace(db: Queryable, ctx: WorkspaceContext): WorkspaceScope {
  return new BoundWorkspaceScope(db, ctx);
}
