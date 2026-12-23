/**
 * Three-way merge of JSON objects, key by key: the git merge driver the "AI fix" workflow uses for
 * the message catalogs (`apps/web/messages/*.json`), so two pull requests that each add their own
 * keys merge without an AI and without conflict markers.
 *
 * A key changed on one side only takes that side's value; a key added on both sides with the same
 * value is kept once; nested objects merge recursively. A key changed differently on both sides, or
 * changed on one side and deleted on the other, is a conflict: the caller leaves the file to be
 * resolved by hand (or by the AI). Key order follows "ours"; keys only "theirs" added go after them.
 */

export type Json = null | boolean | number | string | readonly Json[] | JsonObject;
export interface JsonObject {
  readonly [key: string]: Json;
}

export type JsonMergeResult =
  | { readonly ok: true; readonly merged: Json }
  | { readonly ok: false; readonly conflicts: readonly string[] };

export type JsonTextMergeResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly conflicts: readonly string[] };

function isArray(value: Json | undefined): value is readonly Json[] {
  return Array.isArray(value);
}

function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !isArray(value);
}

function same(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  if (isArray(a) && isArray(b)) {
    return a.length === b.length && a.every((item, index) => same(item, b[index]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]))
    );
  }
  return false;
}

function at(object: JsonObject, key: string): Json | undefined {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

function mergeValue(
  path: string,
  base: Json | undefined,
  ours: Json | undefined,
  theirs: Json | undefined,
  conflicts: string[],
): Json | undefined {
  if (same(ours, theirs)) return ours;
  if (same(base, ours)) return theirs;
  if (same(base, theirs)) return ours;
  if (isObject(ours) && isObject(theirs) && (base === undefined || isObject(base))) {
    const parent = base ?? {};
    const merged: Record<string, Json> = {};
    const keys = [
      ...Object.keys(ours),
      ...Object.keys(theirs).filter((k) => !Object.hasOwn(ours, k)),
    ];
    for (const key of keys) {
      const value = mergeValue(
        path === "" ? key : `${path}.${key}`,
        at(parent, key),
        at(ours, key),
        at(theirs, key),
        conflicts,
      );
      if (value !== undefined) merged[key] = value;
    }
    return merged;
  }
  conflicts.push(path === "" ? "(root)" : path);
  return ours;
}

/** Merges `ours` and `theirs`, both changed from `base` (`undefined`: the file is new on both). */
export function mergeJson(base: Json | undefined, ours: Json, theirs: Json): JsonMergeResult {
  const conflicts: string[] = [];
  const merged = mergeValue("", base, ours, theirs, conflicts);
  if (conflicts.length > 0) return { ok: false, conflicts };
  // Never undefined here: a value is only dropped when a side deleted its key, and the root has none.
  return { ok: true, merged: merged as Json };
}

function parse(text: string): Json {
  return JSON.parse(text) as Json;
}

/**
 * The merge on file contents, as git passes them to a merge driver. An empty base means the file
 * was added on both sides. Text that is not valid JSON is a conflict. The result is formatted like
 * Prettier formats these files: two-space indentation and a final newline.
 */
export function mergeJsonText(base: string, ours: string, theirs: string): JsonTextMergeResult {
  let parsed: [Json | undefined, Json, Json];
  try {
    parsed = [base.trim() === "" ? undefined : parse(base), parse(ours), parse(theirs)];
  } catch {
    return { ok: false, conflicts: ["(invalid JSON)"] };
  }
  const result = mergeJson(...parsed);
  if (!result.ok) return result;
  return { ok: true, text: `${JSON.stringify(result.merged, null, 2)}\n` };
}
