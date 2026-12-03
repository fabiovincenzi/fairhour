import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * `created_at` / `updated_at` columns keyed by their snake_case column names. Every other table in
 * the schema uses camelCase property keys, but Better Auth's Drizzle adapter addresses the auth
 * tables by the database column name (`fieldName`), so these four tables expose snake_case keys.
 */
function authTimestamps() {
  return {
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  };
}

export const users = pgTable(
  "users",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull(),
    email_verified: boolean("email_verified").notNull().default(false),
    image: text(),
    locale: text().notNull().default("en"),
    time_zone: text("time_zone").notNull().default("UTC"),
    ...authTimestamps(),
  },
  (t) => [
    uniqueIndex("users_email_unique").on(t.email),
    index("users_created_at_idx").on(t.created_at),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(),
    token: text().notNull(),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    ip_address: text("ip_address"),
    user_agent: text("user_agent"),
    ...authTimestamps(),
  },
  (t) => [
    uniqueIndex("sessions_token_unique").on(t.token),
    index("sessions_user_id_idx").on(t.user_id),
    index("sessions_expires_at_idx").on(t.expires_at),
  ],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text().primaryKey(),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    account_id: text("account_id").notNull(),
    provider_id: text("provider_id").notNull(),
    access_token: text("access_token"),
    refresh_token: text("refresh_token"),
    id_token: text("id_token"),
    access_token_expires_at: timestamp("access_token_expires_at", { withTimezone: true }),
    refresh_token_expires_at: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text(),
    password: text(),
    ...authTimestamps(),
  },
  (t) => [
    uniqueIndex("accounts_provider_account_unique").on(t.provider_id, t.account_id),
    index("accounts_user_id_idx").on(t.user_id),
  ],
);

/**
 * WebAuthn credentials registered through Better Auth's passkey plugin (DATA-007). The plugin's
 * model fields are camel-case; `PASSKEY_TABLE_FIELD_MAP` in `@fairhour/api` maps them to these
 * snake-case columns, as for the other auth tables.
 */
export const passkeys = pgTable(
  "passkeys",
  {
    id: text().primaryKey(),
    name: text(),
    public_key: text("public_key").notNull(),
    user_id: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credential_id: text("credential_id").notNull(),
    counter: integer().notNull(),
    device_type: text("device_type").notNull(),
    backed_up: boolean("backed_up").notNull(),
    transports: text(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    aaguid: text(),
  },
  (t) => [
    uniqueIndex("passkeys_credential_id_unique").on(t.credential_id),
    index("passkeys_user_id_idx").on(t.user_id),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...authTimestamps(),
  },
  (t) => [
    index("verifications_identifier_idx").on(t.identifier),
    index("verifications_expires_at_idx").on(t.expires_at),
  ],
);
