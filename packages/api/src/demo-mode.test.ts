import { describe, expect, it } from "vitest";
import { assertDemoModeAllows } from "./demo-mode";

describe("assertDemoModeAllows", () => {
  it("allows a setting change outside demo mode", () => {
    expect(() => {
      assertDemoModeAllows(undefined, "Account deletion");
    }).not.toThrow();
    expect(() => {
      assertDemoModeAllows(false, "Account deletion");
    }).not.toThrow();
  });

  it("rejects a setting change in demo mode with a named reason", () => {
    expect(() => {
      assertDemoModeAllows(true, "Account deletion");
    }).toThrow(/disabled in demo mode/);
    expect(() => {
      assertDemoModeAllows(true, "Account deletion");
    }).toThrow(/Account deletion/);
  });
});
