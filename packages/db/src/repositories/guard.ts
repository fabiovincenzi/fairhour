import { toRepositoryError } from "./errors.ts";

/**
 * Run a query and translate a driver failure into a typed repository error. Drizzle wraps driver
 * failures in a query error whose `cause` is the Postgres error, so the chain is walked.
 */
export async function guardQuery<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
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
