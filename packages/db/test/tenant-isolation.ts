import { describe, expect, it } from "vitest";
import type { Id } from "../src/repositories/context.ts";
import { NotFoundError } from "../src/repositories/errors.ts";

/**
 * What a test gives the isolation kit: a row that belongs to another workspace and the repository
 * calls under test, all scoped to the workspace that must not see it.
 */
export interface TenantIsolationFixture<T> {
  /** Id of a row owned by a different workspace. */
  readonly foreignId: Id;
  /** Read through the repository under test; a foreign row must come back as null. */
  get(id: Id): Promise<T | null>;
  /** Update through the repository under test; a foreign row must be rejected. */
  update(id: Id): Promise<unknown>;
  /** Delete through the repository under test; a foreign row must be rejected. */
  remove(id: Id): Promise<unknown>;
  /** Optional read from the owning workspace, proving the rejected update/delete changed nothing. */
  readForeign?(): Promise<T | null>;
}

export interface TenantIsolationOptions<T> {
  /** Repository name used in the test titles, e.g. `"clients"`. */
  readonly name: string;
  /** Create the foreign row and the fixture; called once per test for a clean state. */
  readonly setup: () => Promise<TenantIsolationFixture<T>>;
}

/**
 * Register the three tenant-isolation tests every repository must pass: reads, updates and deletes
 * of another workspace's row fail and leave the row untouched.
 *
 * ```ts
 * describeTenantIsolation<Client>({
 *   name: "clients",
 *   setup: async () => ({ foreignId: secondWorkspaceClient.id, get, update, remove }),
 * });
 * ```
 */
export function describeTenantIsolation<T>(options: TenantIsolationOptions<T>): void {
  describe(`${options.name}: tenant isolation`, () => {
    it("does not read another workspace's row", async () => {
      const fixture = await options.setup();
      await expect(fixture.get(fixture.foreignId)).resolves.toBeNull();
    });

    it("does not update another workspace's row", async () => {
      const fixture = await options.setup();
      await expect(fixture.update(fixture.foreignId)).rejects.toBeInstanceOf(NotFoundError);

      if (fixture.readForeign !== undefined) {
        await expect(fixture.readForeign()).resolves.not.toBeNull();
      }
    });

    it("does not delete another workspace's row", async () => {
      const fixture = await options.setup();
      await expect(fixture.remove(fixture.foreignId)).rejects.toBeInstanceOf(NotFoundError);

      if (fixture.readForeign !== undefined) {
        await expect(fixture.readForeign()).resolves.not.toBeNull();
      }
    });
  });
}
