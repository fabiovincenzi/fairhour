import { createHash } from "node:crypto";

/**
 * Deterministic UUID derived from stable seed parts (SHA-256, UUID version 5 layout). The demo
 * seed supplies explicit ids so rows have the same identity on a fresh database and can be
 * upserted idempotently.
 */
export function seedUuid(...parts: readonly (string | number)[]): string {
  const digest = createHash("sha256").update(parts.join(":"), "utf8").digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}
