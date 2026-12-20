/**
 * Small deterministic pseudo-random generator for the demo seed. The generator is a self-contained
 * Mulberry32 stream seeded from a string (hashed with FNV-1a), so the seed data is identical on
 * every run and never reads host randomness or the clock.
 */
export interface SeededRandom {
  /** Next pseudo-random float in [0, 1). */
  next(): number;
  /** Uniform integer in [minInclusive, maxInclusive]. */
  integer(minInclusive: number, maxInclusive: number): number;
  /** One element of a non-empty list. */
  pick<T>(items: readonly T[]): T;
  /** True with probability `probability` (0..1). */
  chance(probability: number): boolean;
}

function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function normalizeSeed(seed: number | string): number {
  if (typeof seed === "number") {
    if (!Number.isFinite(seed)) throw new RangeError("The seed must be a finite number or string");
    return seed >>> 0;
  }
  return hashSeed(seed);
}

export function createSeededRandom(seed: number | string): SeededRandom {
  let state = normalizeSeed(seed);

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  function integer(minInclusive: number, maxInclusive: number): number {
    if (
      !Number.isInteger(minInclusive) ||
      !Number.isInteger(maxInclusive) ||
      minInclusive > maxInclusive
    ) {
      throw new RangeError(
        `Expected integer bounds with min <= max, got ${minInclusive}..${maxInclusive}`,
      );
    }
    return minInclusive + Math.floor(next() * (maxInclusive - minInclusive + 1));
  }

  function pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError("Cannot pick from an empty list");
    const index = integer(0, items.length - 1);
    const item = items[index];
    if (item === undefined) throw new Error("Picked index is outside the list");
    return item;
  }

  function chance(probability: number): boolean {
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new RangeError(`Probability must be between 0 and 1, got ${probability}`);
    }
    return next() < probability;
  }

  return { next, integer, pick, chance };
}
