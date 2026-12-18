import { describe, expect, it } from "vitest";
import { isWebhookEvent, WEBHOOK_EVENTS } from "./events.ts";

describe("webhook events", () => {
  it("includes the documented events", () => {
    expect(WEBHOOK_EVENTS).toContain("time_entry.created");
    expect(WEBHOOK_EVENTS).toContain("time_entry.updated");
    expect(WEBHOOK_EVENTS).toContain("invoice.computed");
  });

  it("narrows only a known event", () => {
    expect(isWebhookEvent("time_entry.created")).toBe(true);
    expect(isWebhookEvent("time_entry.archived")).toBe(false);
  });
});
