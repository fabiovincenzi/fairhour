import { eq } from "drizzle-orm";
import { z } from "zod";
import { users } from "../schema/auth.ts";
import type { Queryable } from "./base.ts";
import type { UserId } from "./context.ts";
import { NotFoundError } from "./errors.ts";
import { guardQuery } from "./guard.ts";

/** What the account page shows and edits. The email is managed by sign-in, not here. */
export interface UserProfile {
  readonly id: UserId;
  readonly name: string;
  readonly email: string;
  readonly locale: "en" | "it" | "pt-BR";
  readonly timeZone: string;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const userProfilePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    locale: z.enum(["en", "it", "pt-BR"]),
    timeZone: z.string().min(1).max(64).refine(isTimeZone, { error: "Expected an IANA time zone" }),
  })
  .partial();
export type UserProfilePatch = z.input<typeof userProfilePatchSchema>;

const localeSchema = z.enum(["en", "it", "pt-BR"]);

/**
 * A user's own profile. Users are not tenant rows: every method takes the signed-in user's id
 * from the session, so a user can only read and change their own profile.
 */
export class UserProfiles {
  readonly #db: Queryable;

  constructor(db: Queryable) {
    this.#db = db;
  }

  async get(userId: UserId): Promise<UserProfile> {
    const [row] = await this.#db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (row === undefined) throw new NotFoundError("user", userId);
    return toProfile(row);
  }

  async update(userId: UserId, patch: UserProfilePatch): Promise<UserProfile> {
    const value = userProfilePatchSchema.parse(patch);
    const [row] = await guardQuery(() =>
      this.#db
        .update(users)
        .set({
          ...(value.name !== undefined ? { name: value.name } : {}),
          ...(value.locale !== undefined ? { locale: value.locale } : {}),
          ...(value.timeZone !== undefined ? { time_zone: value.timeZone } : {}),
          updated_at: new Date(),
        })
        .where(eq(users.id, userId))
        .returning(),
    );
    if (row === undefined) throw new NotFoundError("user", userId);
    return toProfile(row);
  }
}

function toProfile(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    locale: localeSchema.catch("en").parse(row.locale),
    timeZone: row.time_zone,
  };
}
