import { z } from "zod";
import { envSchema } from "../env";

const PLACEHOLDER_PREFIX = "replace-me";

const optionalCredential = z
  .string()
  .transform((value) => (value === "" ? undefined : value))
  .optional();

const secret = z
  .string()
  .min(1, "BETTER_AUTH_SECRET is required")
  .refine((value) => !value.startsWith(PLACEHOLDER_PREFIX), {
    message: "BETTER_AUTH_SECRET must not be the placeholder from .env.example",
  });

/**
 * Environment of Better Auth. It extends the API environment with the secret, the optional OAuth
 * providers and the SMTP settings used by magic links. Empty provider values count as unset, so
 * the blank lines in `.env.example` disable the provider.
 */
export const authEnvSchema = envSchema
  .extend({
    BETTER_AUTH_SECRET: secret,
    GOOGLE_CLIENT_ID: optionalCredential,
    GOOGLE_CLIENT_SECRET: optionalCredential,
    GITHUB_CLIENT_ID: optionalCredential,
    GITHUB_CLIENT_SECRET: optionalCredential,
    SMTP_HOST: z.string().min(1).default("localhost"),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(1025),
    SMTP_USER: z.string().default(""),
    SMTP_PASSWORD: z.string().default(""),
    SMTP_FROM: z.string().min(1).default("Fairhour <no-reply@fairhour.localhost>"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && env.BETTER_AUTH_SECRET.length < 32) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "BETTER_AUTH_SECRET must be at least 32 characters in production",
      });
    }

    const providers = [
      {
        name: "Google",
        id: env.GOOGLE_CLIENT_ID,
        secret: env.GOOGLE_CLIENT_SECRET,
        keys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
      },
      {
        name: "GitHub",
        id: env.GITHUB_CLIENT_ID,
        secret: env.GITHUB_CLIENT_SECRET,
        keys: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
      },
    ] as const;

    for (const provider of providers) {
      if ((provider.id === undefined) !== (provider.secret === undefined)) {
        const [idKey, secretKey] = provider.keys;
        ctx.addIssue({
          code: "custom",
          path: [provider.id === undefined ? idKey : secretKey],
          message: `${provider.name} OAuth needs both ${idKey} and ${secretKey}`,
        });
      }
    }
  });

export type AuthEnv = z.infer<typeof authEnvSchema>;

/** Validate the environment for authentication, without reading globals at import time. */
export function parseAuthEnv(source: Record<string, string | undefined> = process.env): AuthEnv {
  return authEnvSchema.parse(source);
}
