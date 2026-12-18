import { describe, expect, it } from "vitest";

import { MemoryStorage } from "../test/memory-storage";
import { createDefaultIdleSettings, idleSettingsSchema } from "./model";
import { IDLE_STORAGE_KEY, readIdleSettings, writeIdleSettings } from "./store";

describe("readIdleSettings", () => {
  it("uses the twelve-minute default when nothing is stored", () => {
    expect(readIdleSettings(new MemoryStorage())).toEqual(createDefaultIdleSettings());
  });

  it("round-trips the threshold", () => {
    const storage = new MemoryStorage();

    writeIdleSettings(storage, { thresholdSeconds: 300 });

    expect(readIdleSettings(storage)).toEqual({ thresholdSeconds: 300 });
  });

  it("removes corrupt JSON and outdated shapes", () => {
    const storage = new MemoryStorage();

    storage.setItem(IDLE_STORAGE_KEY, "{not json");
    expect(readIdleSettings(storage)).toEqual(createDefaultIdleSettings());
    expect(storage.getItem(IDLE_STORAGE_KEY)).toBeNull();

    storage.setItem(IDLE_STORAGE_KEY, JSON.stringify({ thresholdSeconds: 10 }));
    expect(readIdleSettings(storage)).toEqual(createDefaultIdleSettings());
    expect(storage.getItem(IDLE_STORAGE_KEY)).toBeNull();
  });
});

describe("writeIdleSettings", () => {
  it("rejects an invalid threshold instead of saving it", () => {
    const storage = new MemoryStorage();

    expect(() => {
      writeIdleSettings(storage, { thresholdSeconds: 1 });
    }).toThrow();
    expect(storage.getItem(IDLE_STORAGE_KEY)).toBeNull();
  });

  it("writes a strict, versioned shape", () => {
    const storage = new MemoryStorage();

    writeIdleSettings(storage, { thresholdSeconds: 600 });

    expect(idleSettingsSchema.parse(JSON.parse(storage.getItem(IDLE_STORAGE_KEY) ?? ""))).toEqual({
      thresholdSeconds: 600,
    });
  });
});
