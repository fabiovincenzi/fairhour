import { z } from "zod";

/**
 * Environment of the data layer. `DATABASE_URL` is required; `TEST_DATABASE_URL` is the database
 * the integration harness creates its temporary databases in (it falls back to `DATABASE_URL`).
 * `DATABASE_POOL_SIZE` bounds the postgres.js connection pool of one client.
 */
export const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  TEST_DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validate the process environment. The thrown error names the invalid fields but never repeats
 * their values, which could contain credentials.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid database environment: ${details}`);
  }
  return result.data;
}
