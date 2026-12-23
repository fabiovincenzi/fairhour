import { describe, expect, it } from "vitest";
import { seedUuid } from "./ids.ts";

describe("seedUuid", () => {
  it("derives a deterministic version 5 shaped UUID from its parts", () => {
    const id = seedUuid("workspace", "demo-giulia-bianchi-design");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(seedUuid("workspace", "demo-giulia-bianchi-design")).toBe(id);
    expect(seedUuid("workspace", "demo-marco-rossi-sviluppo")).not.toBe(id);
    expect(seedUuid("tag", "workspace", 1)).not.toBe(seedUuid("tag", "workspace", 2));
  });
});
