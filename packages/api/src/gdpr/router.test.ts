import type { Queryable } from "@fairhour/db";
import { describe, expect, it } from "vitest";
import type { Context } from "../context";
import { createLogger } from "../logger";
import { createCallerFactory } from "../trpc";
import { createGdprRouter } from "./router";
import { appRouter } from "../routers";
import type { GdprService } from "./service";
import {
  GDPR_INVOICE_RETENTION,
  type DeleteAccountRequest,
  type GdprDeletionResult,
  type GdprExportDocument,
} from "./types";

const logger = createLogger({ level: "silent" });
const db = {} as Queryable;
const session = { id: "session-1", userId: "user-1", expiresAt: new Date("2026-12-01") };
const authed: Context = { session, workspace: null, logger, db };
const anonymous: Context = { session: null, workspace: null, logger, db };

const document: GdprExportDocument = {
  format: "fairhour.gdpr.export",
  version: 1,
  generatedAt: "2026-03-04T05:06:07.000Z",
  subject: {
    id: "user-1",
    name: "Ada Lovelace",
    email: "ada@example.com",
    locale: "en",
    timeZone: "Europe/Rome",
    createdAt: "2026-01-02T03:04:05.000Z",
    updatedAt: "2026-02-03T04:05:06.000Z",
  },
  workspaces: [],
  retention: { invoices: GDPR_INVOICE_RETENTION },
};

const deletion: GdprDeletionResult = {
  deleted: true,
  anonymizedAt: "2026-03-04T05:06:07.000Z",
  invoicesRetained: 2,
  retention: { invoices: GDPR_INVOICE_RETENTION },
};

interface ServiceOverrides {
  readonly exportData?: GdprService["exportData"];
  readonly deleteAccount?: GdprService["deleteAccount"];
}

function serviceWith(overrides: ServiceOverrides = {}): GdprService {
  return {
    exportData: overrides.exportData ?? (() => Promise.resolve(document)),
    deleteAccount: overrides.deleteAccount ?? (() => Promise.resolve(deletion)),
  };
}

function callerFor(service: GdprService) {
  const createCaller = createCallerFactory(createGdprRouter());
  return (context: Context = authed) => createCaller({ ...context, gdprService: service });
}

describe("GDPR router", () => {
  it("is mounted on the app router", () => {
    expect(appRouter._def.record.gdpr).toBeDefined();
  });

  it("requires a session for both endpoints", async () => {
    const createCaller = callerFor(serviceWith());

    await expect(createCaller(anonymous).exportData()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(
      createCaller(anonymous).deleteAccount({ confirmation: "DELETE" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("exports the signed-in user's data and never a user id from the input", async () => {
    let received: string | undefined;
    const createCaller = callerFor(
      serviceWith({
        exportData: (userId) => {
          received = userId;
          return Promise.resolve(document);
        },
      }),
    );

    await expect(createCaller(authed).exportData()).resolves.toEqual(document);
    expect(received).toBe("user-1");
  });

  it("maps a missing account on export to NOT_FOUND", async () => {
    const createCaller = callerFor(serviceWith({ exportData: () => Promise.resolve(null) }));

    await expect(createCaller(authed).exportData()).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Account not found",
    });
  });

  it("passes the confirmation and the signed-in user id to the deletion", async () => {
    let received: { readonly userId: string; readonly request: DeleteAccountRequest } | undefined;
    const createCaller = callerFor(
      serviceWith({
        deleteAccount: (userId, request) => {
          received = { userId, request };
          return Promise.resolve(deletion);
        },
      }),
    );

    await expect(createCaller(authed).deleteAccount({ confirmation: "DELETE" })).resolves.toEqual(
      deletion,
    );
    expect(received).toEqual({ userId: "user-1", request: { confirmation: "DELETE" } });
  });

  it("refuses account deletion in demo mode", async () => {
    let called = false;
    const createCaller = callerFor(
      serviceWith({
        deleteAccount: () => {
          called = true;
          return Promise.resolve(deletion);
        },
      }),
    );

    await expect(
      createCaller({ ...authed, demoMode: true }).deleteAccount({ confirmation: "DELETE" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Account deletion is disabled in demo mode",
    });
    expect(called).toBe(false);
  });

  it("rejects an invalid confirmation with BAD_REQUEST before deleting", async () => {
    let called = false;
    const createCaller = callerFor(
      serviceWith({
        deleteAccount: () => {
          called = true;
          return Promise.resolve(deletion);
        },
      }),
    );

    await expect(
      createCaller(authed).deleteAccount({ confirmation: "yes" } as never),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(called).toBe(false);
  });

  it("maps a missing account on deletion to NOT_FOUND", async () => {
    const createCaller = callerFor(serviceWith({ deleteAccount: () => Promise.resolve(null) }));

    await expect(
      createCaller(authed).deleteAccount({ confirmation: "DELETE" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Account not found" });
  });

  it("reports a missing GDPR service as a wiring error", async () => {
    const createCaller = createCallerFactory(createGdprRouter());

    await expect(createCaller(authed).exportData()).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "GDPR service is not configured",
    });
  });
});
