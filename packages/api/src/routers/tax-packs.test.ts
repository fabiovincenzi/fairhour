import type { Queryable } from "@fairhour/db";
import { describe, expect, it } from "vitest";
import type { Context } from "../context";
import { createLogger } from "../logger";
import { createCallerFactory } from "../trpc";
import { appRouter } from "./index";
import { taxPacksRouter } from "./tax-packs";

const logger = createLogger({ level: "silent" });
const db = {} as Queryable;
const anonymous: Context = { session: null, workspace: null, logger, db };
const caller = createCallerFactory(taxPacksRouter)(anonymous);

describe("taxPacks router", () => {
  it("is mounted on the API root router", () => {
    expect(appRouter._def.record.taxPacks).toBeDefined();
  });
});

describe("taxPacks.list", () => {
  it("lists the installed packs in English by default", async () => {
    const packs = await caller.list();

    expect(packs.map((pack) => pack.id)).toEqual(["it", "generic"]);
    expect(packs.map((pack) => pack.name)).toEqual(["Italy", "Generic"]);
    expect(packs[0]?.countries).toEqual(["IT"]);
    expect(packs[1]?.countries).toBe("any");
  });

  it("localizes the names and descriptions", async () => {
    const packs = await caller.list({ locale: "it" });

    expect(packs.map((pack) => pack.name)).toEqual(["Italia", "Generico"]);
    expect(packs[0]?.description).toContain("Professionisti");
  });

  it("rejects an invalid locale tag", async () => {
    await expect(caller.list({ locale: "not a tag!" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});

describe("taxPacks.describe", () => {
  it("returns the configuration JSON Schema for the settings form", async () => {
    const pack = await caller.describe({ id: "generic" });

    expect(pack).toMatchObject({
      id: "generic",
      countries: "any",
      name: "Generic",
      locales: ["en", "it"],
      configJsonSchema: { type: "object" },
    });
    expect(pack.configJsonSchema.properties).toMatchObject({
      taxLabel: { type: "string" },
    });
    expect(pack.configJsonSchema.required).toEqual(["tax"]);
  });

  it("localizes the description and supports packs with several countries", async () => {
    const pack = await caller.describe({ id: "it", locale: "it-IT" });

    expect(pack).toMatchObject({ id: "it", countries: ["IT"], name: "Italia" });
    expect(JSON.stringify(pack.configJsonSchema)).toContain('"regime"');
  });

  it("reports an unknown pack with NOT_FOUND", async () => {
    await expect(caller.describe({ id: "xx" })).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: 'Unknown tax pack "xx"',
    });
  });

  it("rejects an empty id and unknown keys", async () => {
    await expect(caller.describe({ id: "" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.describe({ id: "it", extra: true } as unknown as { id: string }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
