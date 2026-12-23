import type { Queryable } from "../src/repositories/base.ts";

type TerminalResult = readonly unknown[] | Error;

export interface FakeDatabase {
  readonly db: Queryable;
}

/**
 * A chainable stand-in for Drizzle's query builders. Each awaited terminal (`returning`, `limit`
 * or the builder itself) consumes the next queued result, so a unit test can exercise repository
 * mapping and control flow without a real PostgreSQL.
 */
export function fakeDatabase(...results: TerminalResult[]): FakeDatabase {
  const queue = [...results];

  function builder(): Record<string, unknown> {
    const chain: Record<string, unknown> = {};
    for (const method of [
      "from",
      "where",
      "orderBy",
      "limit",
      "for",
      "innerJoin",
      "leftJoin",
      "groupBy",
      "having",
      "values",
      "onConflictDoUpdate",
      "onConflictDoNothing",
      "set",
      "returning",
    ]) {
      chain[method] = () => chain;
    }
    chain.then = (
      onFulfilled?: ((value: unknown) => unknown) | null,
      onRejected?: ((reason: unknown) => unknown) | null,
    ) => {
      const next = queue.shift() ?? [];
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
      return promise.then(onFulfilled, onRejected);
    };
    return chain;
  }

  const db = {
    select: () => builder(),
    insert: () => builder(),
    update: () => builder(),
    delete: () => builder(),
    transaction: <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => fn(db),
  } as unknown as Queryable;

  return { db };
}
