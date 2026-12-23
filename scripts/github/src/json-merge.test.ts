import { describe, expect, it } from "vitest";
import { mergeJson, mergeJsonText } from "./json-merge.ts";

describe("mergeJson", () => {
  const base = { nav: { home: "Home", clients: "Clients" }, timer: { start: "Start" } };

  it("keeps the keys both sides added, ours first", () => {
    const ours = { ...base, budgets: { title: "Budgets" } };
    const theirs = { ...base, reports: { title: "Reports" } };
    const result = mergeJson(base, ours, theirs);
    expect(result).toEqual({
      ok: true,
      merged: { ...base, budgets: { title: "Budgets" }, reports: { title: "Reports" } },
    });
    expect(result.ok && Object.keys(result.merged as object)).toEqual([
      "nav",
      "timer",
      "budgets",
      "reports",
    ]);
  });

  it("merges keys added to the same namespace on both sides", () => {
    const ours = { ...base, nav: { ...base.nav, budgets: "Budgets" } };
    const theirs = { ...base, nav: { ...base.nav, reports: "Reports" } };
    expect(mergeJson(base, ours, theirs)).toEqual({
      ok: true,
      merged: {
        ...base,
        nav: { home: "Home", clients: "Clients", budgets: "Budgets", reports: "Reports" },
      },
    });
  });

  it("takes the side that changed a value", () => {
    const ours = { ...base, timer: { start: "Start timer" } };
    expect(mergeJson(base, ours, base)).toEqual({ ok: true, merged: ours });
    expect(mergeJson(base, base, ours)).toEqual({ ok: true, merged: ours });
  });

  it("keeps a key both sides added with the same value once", () => {
    const both = { ...base, budgets: { title: "Budgets" } };
    expect(mergeJson(base, both, { ...both })).toEqual({ ok: true, merged: both });
  });

  it("drops a key one side deleted and the other left alone", () => {
    const withoutTimer = { nav: base.nav };
    expect(mergeJson(base, withoutTimer, base)).toEqual({ ok: true, merged: withoutTimer });
    expect(mergeJson(base, base, withoutTimer)).toEqual({ ok: true, merged: withoutTimer });
  });

  it("drops a nested key one side deleted while the other added elsewhere", () => {
    const ours = { nav: { home: "Home" }, timer: base.timer };
    const theirs = { ...base, reports: { title: "Reports" } };
    expect(mergeJson(base, ours, theirs)).toEqual({
      ok: true,
      merged: { nav: { home: "Home" }, timer: base.timer, reports: { title: "Reports" } },
    });
    expect(mergeJson(base, theirs, ours)).toEqual({
      ok: true,
      merged: { nav: { home: "Home" }, timer: base.timer, reports: { title: "Reports" } },
    });
  });

  it("reports a value changed differently on both sides", () => {
    const ours = { ...base, timer: { start: "Go" } };
    const theirs = { ...base, timer: { start: "Begin" } };
    expect(mergeJson(base, ours, theirs)).toEqual({ ok: false, conflicts: ["timer.start"] });
  });

  it("reports a key added on both sides with different values", () => {
    const ours = { ...base, budgets: { title: "Budgets" } };
    const theirs = { ...base, budgets: { title: "Budget" } };
    expect(mergeJson(base, ours, theirs)).toEqual({ ok: false, conflicts: ["budgets.title"] });
  });

  it("reports a key changed on one side and deleted on the other", () => {
    const ours = { ...base, timer: { start: "Go" } };
    const theirs = { nav: base.nav };
    expect(mergeJson(base, ours, theirs)).toEqual({ ok: false, conflicts: ["timer"] });
    expect(mergeJson(base, theirs, ours)).toEqual({ ok: false, conflicts: ["timer"] });
  });

  it("reports an object replaced by a string", () => {
    const ours = { ...base, timer: "Timer" };
    const theirs = { ...base, timer: { start: "Begin" } };
    expect(mergeJson(base, ours, theirs)).toEqual({ ok: false, conflicts: ["timer"] });
  });

  it("compares arrays by value and reports arrays changed on both sides", () => {
    const withList = { list: ["a", "b"] };
    expect(mergeJson(withList, { list: ["a", "b", "c"] }, withList)).toEqual({
      ok: true,
      merged: { list: ["a", "b", "c"] },
    });
    expect(mergeJson(withList, { list: ["a", "c"] }, { list: ["a", "c"] })).toEqual({
      ok: true,
      merged: { list: ["a", "c"] },
    });
    expect(mergeJson(withList, { list: ["a"] }, { list: ["b"] })).toEqual({
      ok: false,
      conflicts: ["list"],
    });
  });

  it("merges a file both sides added from scratch", () => {
    expect(mergeJson(undefined, { a: "1" }, { b: "2" })).toEqual({
      ok: true,
      merged: { a: "1", b: "2" },
    });
  });

  it("reports different top-level values that are not objects", () => {
    expect(mergeJson("base", "ours", "theirs")).toEqual({ ok: false, conflicts: ["(root)"] });
  });

  it("treats null, numbers and booleans as plain values", () => {
    const start = { a: null, b: 1, c: true };
    expect(mergeJson(start, { ...start, a: "x" }, { ...start, b: 2 })).toEqual({
      ok: true,
      merged: { a: "x", b: 2, c: true },
    });
    expect(mergeJson(start, { ...start, c: false }, { ...start, c: null })).toEqual({
      ok: false,
      conflicts: ["c"],
    });
  });
});

describe("mergeJsonText", () => {
  const base = '{\n  "nav": {\n    "home": "Home"\n  }\n}\n';

  it("formats the result with two spaces and a final newline", () => {
    const ours = '{\n  "nav": {\n    "home": "Home",\n    "a": "A"\n  }\n}\n';
    const theirs = '{\n  "nav": {\n    "home": "Home",\n    "b": "Bé"\n  }\n}\n';
    expect(mergeJsonText(base, ours, theirs)).toEqual({
      ok: true,
      text: '{\n  "nav": {\n    "home": "Home",\n    "a": "A",\n    "b": "Bé"\n  }\n}\n',
    });
  });

  it("treats an empty base as a file added on both sides", () => {
    expect(mergeJsonText("", '{"a": "1"}', '{"b": "2"}')).toEqual({
      ok: true,
      text: '{\n  "a": "1",\n  "b": "2"\n}\n',
    });
  });

  it("reports text that is not JSON as a conflict", () => {
    expect(mergeJsonText(base, "<<<<<<< ours", base)).toEqual({
      ok: false,
      conflicts: ["(invalid JSON)"],
    });
  });

  it("passes conflicts through", () => {
    expect(mergeJsonText(base, '{"nav": {"home": "A"}}', '{"nav": {"home": "B"}}')).toEqual({
      ok: false,
      conflicts: ["nav.home"],
    });
  });
});
