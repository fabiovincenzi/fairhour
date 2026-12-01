import { and, asc, eq, ilike, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { tags } from "../schema/tags.ts";
import { WorkspaceRepository } from "./base.ts";
import type {
  ArchiveFields,
  AuditFields,
  Id,
  ListOptions,
  New,
  Page,
  Patch,
  WorkspaceContext,
} from "./context.ts";
import { toRepositoryError } from "./errors.ts";

/** A tag of the workspace, used to label time entries. */
export interface Tag extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly name: string;
  readonly color: string | null;
}

export interface TagListOptions extends ListOptions {
  /** Matches the tag name, case-insensitively. */
  readonly query?: string;
}

const tagObjectSchema = z.object({
  name: z.string().min(1).max(64),
  color: z.string().nullable(),
});

/** Validation for creating a tag. */
export const newTagSchema = tagObjectSchema;

/** Validation for an update; every field is optional but unknown keys are stripped. */
export const tagPatchSchema = tagObjectSchema.partial();

type TagRow = typeof tags.$inferSelect;
type TagPatchInput = z.infer<typeof tagPatchSchema>;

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

function toTag(row: TagRow): Tag {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    color: row.color,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    archivedBy: row.archivedBy,
  };
}

function insertValues(value: New<Tag>, ctx: WorkspaceContext): typeof tags.$inferInsert {
  return {
    workspaceId: ctx.workspaceId,
    name: value.name,
    color: value.color,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
}

function patchValues(patch: TagPatchInput): Partial<typeof tags.$inferInsert> {
  const values: Partial<typeof tags.$inferInsert> = {};
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.color !== undefined) values.color = patch.color;
  return values;
}

/** CRUD, archive/restore and listing for the tags of one workspace. */
export class TagsRepository extends WorkspaceRepository {
  async list(options: TagListOptions = {}): Promise<Page<Tag>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [eq(tags.workspaceId, this.ctx.workspaceId)];

    if (options.includeArchived !== true) conditions.push(isNull(tags.archivedAt));

    const query = options.query?.trim();
    if (query !== undefined && query !== "") {
      conditions.push(ilike(tags.name, `%${query}%`));
    }

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(lower(${tags.name}), ${tags.id}) > (lower(${cursor.name}), ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(tags)
      .where(and(...conditions))
      .orderBy(sql`lower(${tags.name}) asc`, asc(tags.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toTag(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<Tag | null> {
    const [row] = await this.db.select().from(tags).where(this.tenantWhere(tags, id)).limit(1);
    return row === undefined ? null : toTag(row);
  }

  async create(input: New<Tag>): Promise<Tag> {
    const value = newTagSchema.parse(input);
    const row = await guard(async () => {
      const [created] = await this.db
        .insert(tags)
        .values(insertValues(value, this.ctx))
        .returning();
      return created;
    });
    if (row === undefined) throw new Error("tags insert returned no row");
    return toTag(row);
  }

  async update(id: Id, patch: Patch<Tag>): Promise<Tag> {
    const value = tagPatchSchema.parse(patch);
    const row = await guard(async () => {
      const [updated] = await this.db
        .update(tags)
        .set({ ...patchValues(value), updatedBy: this.ctx.userId })
        .where(this.tenantWhere(tags, id))
        .returning();
      return updated;
    });
    return toTag(this.requireRow(row, "tag", id));
  }

  async archive(id: Id): Promise<Tag> {
    const row = await guard(async () => {
      const [updated] = await this.db
        .update(tags)
        .set({
          archivedAt: new Date(),
          archivedBy: this.ctx.userId,
          updatedBy: this.ctx.userId,
        })
        .where(this.tenantWhere(tags, id))
        .returning();
      return updated;
    });
    return toTag(this.requireRow(row, "tag", id));
  }

  async restore(id: Id): Promise<Tag> {
    const row = await guard(async () => {
      const [updated] = await this.db
        .update(tags)
        .set({ archivedAt: null, archivedBy: null, updatedBy: this.ctx.userId })
        .where(this.tenantWhere(tags, id))
        .returning();
      return updated;
    });
    return toTag(this.requireRow(row, "tag", id));
  }

  async delete(id: Id): Promise<void> {
    const row = await guard(async () => {
      const [deleted] = await this.db
        .delete(tags)
        .where(this.tenantWhere(tags, id))
        .returning({ id: tags.id });
      return deleted;
    });
    this.requireRow(row, "tag", id);
  }
}
