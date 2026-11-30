import * as z from "zod";

/** A Fairhour server address. HTTP is allowed for local and self-hosted development servers. */
export const serverUrlSchema = z
  .string()
  .trim()
  .min(1)
  .pipe(z.url({ protocol: /^https?$/ }))
  .transform((value) => new URL(value).toString().replace(/\/+$/, ""));

/** The credentials a desktop client stores to call any Fairhour server with a personal token. */
export const credentialsSchema = z.strictObject({
  serverUrl: serverUrlSchema,
  token: z.string().trim().min(1),
});

export type Credentials = z.infer<typeof credentialsSchema>;

/** The subset of the Web Storage API the credentials store needs. */
export interface CredentialsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const CREDENTIALS_STORAGE_KEY = "fairhour.desktop.credentials.v1";

/** Reads and validates saved credentials; corrupt or outdated entries are removed. */
export function readCredentials(storage: CredentialsStorage): Credentials | null {
  const raw = storage.getItem(CREDENTIALS_STORAGE_KEY);
  if (raw === null) return null;
  try {
    return credentialsSchema.parse(JSON.parse(raw));
  } catch {
    storage.removeItem(CREDENTIALS_STORAGE_KEY);
    return null;
  }
}

/** Validates and saves credentials for the next launch. */
export function writeCredentials(storage: CredentialsStorage, credentials: Credentials): void {
  storage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify(credentialsSchema.parse(credentials)));
}

export function clearCredentials(storage: CredentialsStorage): void {
  storage.removeItem(CREDENTIALS_STORAGE_KEY);
}
