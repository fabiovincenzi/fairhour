import { demoModeSchema } from "@fairhour/db";
import { z } from "zod";

/**
 * Environment variables that configure authentication (Better Auth) and the outgoing magic-link
 * email. Validated once at the process boundary, like the rest of `@fairhour/api`'s environment.
 */

/** Minimum length a secret must have before it is accepted in production. */
export const SECRET_MIN_LENGTH = 32;

/**
 * `.env.example` ships placeholder values that start with this prefix. They are documentation, not
 * secrets: a request must never run against one, so the schema rejects them in every environment.
 */
export const PLACEHOLDER_PREFIX = "replace-me";

const placeholderError = (name: string): string =>
  `${name} is a placeholder from .env.example; replace it with a real secret`;

/** Treat an empty environment value as "not set", matching how `.env.example` leaves providers off. */
const unsetWhenEmpty = (value: unknown): unknown => (value === "" ? undefined : value);

/**
 * A required secret. It must be present and must never be one of the `.env.example` placeholders;
 * the length floor for production is checked on the whole schema because it depends on `NODE_ENV`.
 */
const requiredSecret = (name: string) =>
  z
    .string()
    .min(1)
    .refine((value) => !value.startsWith(PLACEHOLDER_PREFIX), { error: placeholderError(name) });

/** An optional OAuth client secret: empty means the provider is off, `replace-me…` is rejected. */
const optionalSecret = (name: string) =>
  z.preprocess(
    unsetWhenEmpty,
    z
      .string()
      .min(1)
      .refine((value) => !value.startsWith(PLACEHOLDER_PREFIX), { error: placeholderError(name) })
      .optional(),
  );

/** An optional plain string: empty means unset (used for OAuth client ids). */
const optionalString = z.preprocess(unsetWhenEmpty, z.string().min(1).optional());

export const authEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:3000"),
    BETTER_AUTH_SECRET: requiredSecret("BETTER_AUTH_SECRET"),
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalSecret("GOOGLE_CLIENT_SECRET"),
    GITHUB_CLIENT_ID: optionalString,
    GITHUB_CLIENT_SECRET: optionalSecret("GITHUB_CLIENT_SECRET"),
    SMTP_HOST: z.string().min(1).default("localhost"),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,
    SMTP_FROM: z.string().min(1).default("Fairhour <no-reply@fairhour.localhost>"),
    DEMO_MODE: demoModeSchema,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;

    const secrets = [
      ["BETTER_AUTH_SECRET", env.BETTER_AUTH_SECRET],
      ["GOOGLE_CLIENT_SECRET", env.GOOGLE_CLIENT_SECRET],
      ["GITHUB_CLIENT_SECRET", env.GITHUB_CLIENT_SECRET],
    ] as const;

    for (const [name, value] of secrets) {
      if (value !== undefined && value.length < SECRET_MIN_LENGTH) {
        ctx.addIssue({
          code: "custom",
          path: [name],
          message: `${name} must be at least ${SECRET_MIN_LENGTH} characters in production`,
        });
      }
    }
  });

export type AuthEnv = z.infer<typeof authEnvSchema>;

/**
 * Validate the authentication environment. The thrown messages name the offending variables but
 * never repeat their values, which are secrets.
 */
export function parseAuthEnv(source: Record<string, string | undefined> = process.env): AuthEnv {
  return authEnvSchema.parse(source);
}
