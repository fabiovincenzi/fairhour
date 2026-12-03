import { MissingRateError } from "@fairhour/core";
import type { Queryable } from "@fairhour/db";
import { RuleExecutionError } from "@fairhour/tax-core";
import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Context } from "./context";
import { createLogger } from "./logger";
import { appRouter, createCaller } from "./routers";
import {
  authedProcedure,
  createCallerFactory,
  publicProcedure,
  router,
  workspaceProcedure,
} from "./trpc";

const logger = createLogger({ level: "silent" });
const db = {} as Queryable;

const anonymous: Context = { session: null, workspace: null, logger, db };
const session = { id: "session-1", userId: "user-1", expiresAt: new Date("2026-12-01") };
const member: Context = {
  session,
  workspace: { id: "workspace-1", membershipId: "membership-1", role: "member" },
  logger,
  db,
};

const testRouter = router({
  me: authedProcedure.query(({ ctx }) => ({
    sessionId: ctx.session.id,
    userId: ctx.session.userId,
  })),
  tenant: workspaceProcedure.query(({ ctx }) => ({
    workspaceId: ctx.workspace.id,
    role: ctx.workspace.role,
  })),
});

const failingRouter = router({
  zod: publicProcedure.query(() => z.string().parse(42)),
  core: publicProcedure.query(() => {
    throw new MissingRateError("hour");
  }),
  pack: publicProcedure.query(() => {
    throw new RuleExecutionError("rule-1", new Error("client VAT 123"));
  }),
  explicit: publicProcedure.query(() => {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Slow down" });
  }),
});

const createTestCaller = createCallerFactory(testRouter);
const createFailingCaller = createCallerFactory(failingRouter);

describe("health procedure", () => {
  it("is reachable without a session", async () => {
    await expect(createCaller(anonymous).health()).resolves.toEqual({ status: "ok" });
  });

  it("is part of the app router and ignores an authenticated context", async () => {
    await expect(createCaller(member).health()).resolves.toEqual({ status: "ok" });
    expect(appRouter._def.record.health).toBeDefined();
  });
});

describe("procedure builders", () => {
  it("lets an authenticated procedure read the session", async () => {
    await expect(createTestCaller(member).me()).resolves.toEqual({
      sessionId: "session-1",
      userId: "user-1",
    });
  });

  it("rejects an anonymous caller with UNAUTHORIZED", async () => {
    await expect(createTestCaller(anonymous).me()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  });

  it("lets a workspace procedure read the workspace and role", async () => {
    await expect(createTestCaller(member).tenant()).resolves.toEqual({
      workspaceId: "workspace-1",
      role: "member",
    });
  });

  it("rejects a session without a selected workspace with FORBIDDEN", async () => {
    const noWorkspace: Context = { session, workspace: null, logger, db };

    await expect(createTestCaller(noWorkspace).tenant()).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "No workspace selected",
    });
  });

  it("checks the session before the workspace", async () => {
    const workspaceWithoutSession: Context = {
      session: null,
      workspace: { id: "workspace-1", membershipId: "membership-1", role: "owner" },
      logger,
      db,
    };

    await expect(createTestCaller(workspaceWithoutSession).tenant()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

describe("error mapping in procedures", () => {
  it("maps a thrown ZodError to BAD_REQUEST", async () => {
    await expect(createFailingCaller(anonymous).zod()).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Invalid input",
    });
  });

  it("maps a core error to its HTTP code and keeps its message", async () => {
    const failure = await createFailingCaller(anonymous)
      .core()
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ code: "NOT_FOUND" });
    expect((failure as TRPCError).message).toContain("No rate per hour is set");
  });

  it("hides the details of a tax engine bug", async () => {
    const failure = await createFailingCaller(anonymous)
      .pack()
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    });
    expect(String(failure)).not.toContain("123");
  });

  it("passes an explicit TRPCError through", async () => {
    await expect(createFailingCaller(anonymous).explicit()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Slow down",
    });
  });
});
