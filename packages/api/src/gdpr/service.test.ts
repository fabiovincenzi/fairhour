import { describe, expect, it } from "vitest";
import { createGdprService } from "./service";
import {
  GDPR_INVOICE_RETENTION,
  type GdprCollectedData,
  type GdprEraseInput,
  type GdprEraseResult,
  type GdprStore,
} from "./types";

const collected: GdprCollectedData = {
  account: {
    id: "user-1",
    name: "Ada Lovelace",
    email: "ada@example.com",
    locale: "en",
    timeZone: "Europe/Rome",
    createdAt: "2026-01-02T03:04:05.000Z",
    updatedAt: "2026-02-03T04:05:06.000Z",
  },
  workspaces: [],
};

const erased: GdprEraseResult = {
  anonymizedAt: "2026-03-04T05:06:07.000Z",
  invoicesRetained: 4,
};

function storeWith(overrides: Partial<GdprStore> = {}): GdprStore {
  return {
    collect: () => Promise.resolve(collected),
    erase: () => Promise.resolve(erased),
    ...overrides,
  };
}

describe("createGdprService: export", () => {
  it("returns null when the account does not exist", async () => {
    const service = createGdprService({
      store: storeWith({ collect: () => Promise.resolve(null) }),
    });

    await expect(service.exportData("missing")).resolves.toBeNull();
  });

  it("stamps the document with the injected clock", async () => {
    const service = createGdprService({
      store: storeWith(),
      now: () => new Date("2026-05-06T07:08:09.000Z"),
    });

    const document = await service.exportData("user-1");

    expect(document?.generatedAt).toBe("2026-05-06T07:08:09.000Z");
    expect(document?.subject.email).toBe("ada@example.com");
    expect(document?.workspaces).toEqual([]);
  });
});

describe("createGdprService: account deletion", () => {
  it("erases with a unique anonymized email and reports the retained invoices", async () => {
    let received: GdprEraseInput | undefined;
    const service = createGdprService({
      store: storeWith({
        erase: (_userId, input) => {
          received = input;
          return Promise.resolve(erased);
        },
      }),
      now: () => new Date("2026-05-06T07:08:09.000Z"),
      createReplacementEmail: (userId) => `deleted+${userId}@invalid.example`,
    });

    const result = await service.deleteAccount("user-1", { confirmation: "DELETE" });

    expect(received).toEqual({
      at: new Date("2026-05-06T07:08:09.000Z"),
      replacementEmail: "deleted+user-1@invalid.example",
    });
    expect(result).toEqual({
      deleted: true,
      anonymizedAt: "2026-03-04T05:06:07.000Z",
      invoicesRetained: 4,
      retention: { invoices: GDPR_INVOICE_RETENTION },
    });
  });

  it("uses a reserved, generated address by default and the system clock", async () => {
    let received: GdprEraseInput | undefined;
    const service = createGdprService({
      store: storeWith({
        erase: (_userId, input) => {
          received = input;
          return Promise.resolve(erased);
        },
      }),
    });

    const before = Date.now();
    await service.deleteAccount("user-1", { confirmation: "DELETE" });

    expect(received?.replacementEmail).toMatch(
      /^deleted\+[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@invalid\.example$/,
    );
    expect(received?.at.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("rejects a missing confirmation before touching the store", async () => {
    let erased = false;
    const service = createGdprService({
      store: storeWith({
        erase: () => {
          erased = true;
          return Promise.resolve(erasedResult());
        },
      }),
    });

    await expect(
      service.deleteAccount("user-1", { confirmation: "yes" } as never),
    ).rejects.toThrow();
    expect(erased).toBe(false);
  });

  it("returns null when the account does not exist", async () => {
    const service = createGdprService({ store: storeWith({ erase: () => Promise.resolve(null) }) });

    await expect(service.deleteAccount("missing", { confirmation: "DELETE" })).resolves.toBeNull();
  });

  it("rejects a malformed store result instead of reporting a bad deletion", async () => {
    const service = createGdprService({
      store: storeWith({
        erase: () => Promise.resolve({ anonymizedAt: "not-a-date", invoicesRetained: -1 }),
      }),
    });

    await expect(service.deleteAccount("user-1", { confirmation: "DELETE" })).rejects.toThrow();
  });
});

function erasedResult(): GdprEraseResult {
  return { anonymizedAt: "2026-03-04T05:06:07.000Z", invoicesRetained: 0 };
}
