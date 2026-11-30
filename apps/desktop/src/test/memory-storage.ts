import type { CredentialsStorage } from "../lib/auth/credentials";

/** A small in-memory `CredentialsStorage` for tests. */
export class MemoryStorage implements CredentialsStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}
