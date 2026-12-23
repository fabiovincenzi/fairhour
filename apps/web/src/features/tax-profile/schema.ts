/**
 * A small interpreter for the JSON Schema that `taxPacks.describe` returns (zod 4's
 * `z.toJSONSchema` output). It produces form defaults, validates the form value before saving
 * and prunes optional empty fields from the payload. Only the keywords used by the tax packs are
 * interpreted; anything else is left alone.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;

export interface JsonObject {
  [key: string]: JsonValue;
}

export interface JsonSchema {
  readonly type?: string;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean | JsonSchema;
  readonly items?: JsonSchema;
  readonly enum?: readonly JsonValue[];
  readonly const?: JsonValue;
  readonly oneOf?: readonly JsonSchema[];
  readonly anyOf?: readonly JsonSchema[];
  readonly default?: JsonValue;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minItems?: number;
  readonly maxItems?: number;
}

export type ValidationCode =
  | "required"
  | "invalidType"
  | "invalidOption"
  | "pattern"
  | "tooShort"
  | "tooLong"
  | "tooManyItems"
  | "tooFewItems"
  | "belowMinimum"
  | "aboveMaximum"
  | "notAllowed"
  | "invalid";

export interface ValidationIssue {
  readonly path: readonly (string | number)[];
  readonly code: ValidationCode;
  readonly params?: Readonly<Record<string, string | number>>;
}

interface DiscriminatorOption {
  readonly value: JsonValue;
  readonly schema: JsonSchema;
}

export interface Discriminator {
  readonly property: string;
  readonly options: readonly DiscriminatorOption[];
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null) return true;
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => isJsonValue(item));
  if (isJsonObject(value)) return Object.values(value).every((item) => isJsonValue(item));
  return false;
}

/** Convert the API's JSON record into the form's JSON object (dropping anything non-JSON). */
export function toConfigObject(value: Readonly<Record<string, unknown>>): JsonObject {
  const result: JsonObject = {};
  for (const [key, item] of Object.entries(value)) {
    if (isJsonValue(item)) result[key] = item;
  }
  return result;
}

/** The typed view of the schema record the API returns. */
export function toJsonSchema(value: unknown): JsonSchema {
  return isJsonObject(value) ? value : {};
}

export function jsonEquals(left: JsonValue | undefined, right: JsonValue | undefined): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => jsonEquals(item, right[index]));
  }
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(right, key) && jsonEquals(left[key], right[key]),
  );
}

function branchesOf(schema: JsonSchema): readonly JsonSchema[] | undefined {
  return schema.oneOf ?? schema.anyOf;
}

function discriminatorValue(schema: JsonSchema | undefined): JsonValue | undefined {
  if (schema === undefined) return undefined;
  if (schema.const !== undefined) return schema.const;
  if (schema.enum?.length === 1) return schema.enum[0];
  return undefined;
}

/** Find the property that discriminates a `oneOf`/`anyOf` union of object branches. */
export function discriminatorOf(schema: JsonSchema): Discriminator | undefined {
  const branches = branchesOf(schema);
  if (branches === undefined || branches.length < 2) return undefined;
  const first = branches[0];
  if (first?.properties === undefined) return undefined;
  for (const property of Object.keys(first.properties)) {
    const options: DiscriminatorOption[] = [];
    const seen = new Set<string>();
    let valid = true;
    for (const branch of branches) {
      const value = discriminatorValue(branch.properties?.[property]);
      if (value === undefined) {
        valid = false;
        break;
      }
      const key = JSON.stringify(value);
      if (seen.has(key)) {
        valid = false;
        break;
      }
      seen.add(key);
      options.push({ value, schema: branch });
    }
    if (valid && options.length === branches.length) return { property, options };
  }
  return undefined;
}

function fillDefaultObject(schema: JsonSchema, value: JsonObject): JsonObject {
  const result: JsonObject = { ...value };
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    if (result[key] !== undefined) continue;
    const required = schema.required?.includes(key) ?? false;
    if (!required && property.default === undefined && property.const === undefined) continue;
    const child = createDefaultValue(property);
    if (child !== undefined) result[key] = child;
  }
  return result;
}

function objectDefault(schema: JsonSchema): JsonObject {
  const result: JsonObject = {};
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    const required = schema.required?.includes(key) ?? false;
    if (!required && property.default === undefined && property.const === undefined) continue;
    const child = createDefaultValue(property);
    if (child !== undefined) result[key] = child;
  }
  return result;
}

/**
 * The initial value of a schema node: its declared default or const, otherwise a value built from
 * required children and defaults. A required union without a discriminator default is left
 * undefined so the form asks for a choice instead of guessing one.
 */
export function createDefaultValue(schema: JsonSchema): JsonValue | undefined {
  if (schema.const !== undefined) return structuredClone(schema.const);
  if (schema.default !== undefined) {
    const value = structuredClone(schema.default);
    if (isJsonObject(value) && (schema.type === "object" || schema.properties !== undefined)) {
      return fillDefaultObject(schema, value);
    }
    return value;
  }
  const branches = branchesOf(schema);
  if (branches !== undefined) {
    if (discriminatorOf(schema) !== undefined) return undefined;
    const first = branches[0];
    return first === undefined ? undefined : createDefaultValue(first);
  }
  switch (schema.type) {
    case "object":
    case undefined:
      return schema.properties !== undefined ? objectDefault(schema) : undefined;
    case "array":
      return [];
    case "boolean":
      return false;
    case "number":
    case "integer":
      return 0;
    case "null":
      return null;
    case "string":
      return schema.enum === undefined ? "" : undefined;
    default:
      return undefined;
  }
}

/** The initial root configuration for a pack, always a JSON object. */
export function createDefaultConfig(schema: JsonSchema): JsonObject {
  const value = createDefaultValue(schema);
  return isJsonObject(value) ? value : {};
}

function selectedBranch(
  discriminator: Discriminator,
  value: JsonValue | undefined,
): DiscriminatorOption | undefined {
  if (!isJsonObject(value)) return undefined;
  const selected = value[discriminator.property];
  return discriminator.options.find((option) => jsonEquals(option.value, selected));
}

function pushIssue(
  issues: ValidationIssue[],
  path: readonly (string | number)[],
  code: ValidationCode,
  params?: Readonly<Record<string, string | number>>,
): void {
  issues.push(params === undefined ? { path, code } : { path, code, params });
}

function validateString(
  schema: JsonSchema,
  value: string,
  path: readonly (string | number)[],
  issues: ValidationIssue[],
): void {
  if (schema.minLength !== undefined && value.length < schema.minLength) {
    pushIssue(issues, path, "tooShort", { min: schema.minLength });
  }
  if (schema.maxLength !== undefined && value.length > schema.maxLength) {
    pushIssue(issues, path, "tooLong", { max: schema.maxLength });
  }
  if (schema.pattern !== undefined) {
    try {
      if (!new RegExp(schema.pattern).test(value)) pushIssue(issues, path, "pattern");
    } catch {
      pushIssue(issues, path, "pattern");
    }
  }
}

function validateNumber(
  schema: JsonSchema,
  value: number,
  path: readonly (string | number)[],
  issues: ValidationIssue[],
): void {
  if (schema.type === "integer" && !Number.isInteger(value)) {
    pushIssue(issues, path, "invalidType");
  }
  if (schema.minimum !== undefined && value < schema.minimum) {
    pushIssue(issues, path, "belowMinimum", { min: schema.minimum });
  }
  if (schema.maximum !== undefined && value > schema.maximum) {
    pushIssue(issues, path, "aboveMaximum", { max: schema.maximum });
  }
}

function validateArray(
  schema: JsonSchema,
  value: readonly JsonValue[],
  path: readonly (string | number)[],
  issues: ValidationIssue[],
): void {
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    pushIssue(issues, path, "tooFewItems", { min: schema.minItems });
  }
  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    pushIssue(issues, path, "tooManyItems", { max: schema.maxItems });
  }
  const items = schema.items;
  if (items === undefined) return;
  value.forEach((item, index) => {
    validateValue(items, item, [...path, index], issues);
  });
}

function validateObject(
  schema: JsonSchema,
  value: JsonObject,
  path: readonly (string | number)[],
  issues: ValidationIssue[],
): void {
  for (const key of schema.required ?? []) {
    if (value[key] === undefined) pushIssue(issues, [...path, key], "required");
  }
  const properties = schema.properties ?? {};
  for (const [key, property] of Object.entries(properties)) {
    const child = value[key];
    if (child === undefined) continue;
    validateValue(property, child, [...path, key], issues);
  }
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(value)) {
      if (!Object.prototype.hasOwnProperty.call(properties, key)) {
        pushIssue(issues, [...path, key], "notAllowed");
      }
    }
  }
}

function validateUnion(
  schema: JsonSchema,
  value: JsonValue | undefined,
  path: readonly (string | number)[],
  issues: ValidationIssue[],
): void {
  const branches = branchesOf(schema) ?? [];
  const discriminator = discriminatorOf(schema);
  if (discriminator !== undefined) {
    if (!isJsonObject(value)) {
      if (value === undefined) pushIssue(issues, path, "required");
      else pushIssue(issues, path, "invalidType");
      return;
    }
    const selected = value[discriminator.property];
    if (selected === undefined) {
      pushIssue(issues, [...path, discriminator.property], "required");
      return;
    }
    const branch = selectedBranch(discriminator, value);
    if (branch === undefined) {
      pushIssue(issues, [...path, discriminator.property], "invalidOption");
      return;
    }
    validateValue(branch.schema, value, path, issues);
    return;
  }

  if (value === undefined) {
    pushIssue(issues, path, "required");
    return;
  }
  const branchIssues = branches.map((branch) => {
    const collected: ValidationIssue[] = [];
    validateValue(branch, value, path, collected);
    return collected;
  });
  const passing = branchIssues.find((collected) => collected.length === 0);
  if (passing !== undefined) return;
  const best = branchIssues.reduce<ValidationIssue[] | undefined>(
    (current, candidate) =>
      current === undefined || candidate.length < current.length ? candidate : current,
    undefined,
  );
  if (best !== undefined) issues.push(...best);
  else pushIssue(issues, path, "invalid");
}

function validateValue(
  schema: JsonSchema,
  value: JsonValue | undefined,
  path: readonly (string | number)[],
  issues: ValidationIssue[],
): void {
  if (schema.const !== undefined && !jsonEquals(value, schema.const)) {
    pushIssue(issues, path, "invalidOption");
    return;
  }
  if (schema.enum !== undefined && !schema.enum.some((option) => jsonEquals(option, value))) {
    pushIssue(issues, path, "invalidOption");
    return;
  }
  if (branchesOf(schema) !== undefined) {
    validateUnion(schema, value, path, issues);
    return;
  }
  if (value === undefined) {
    pushIssue(issues, path, "required");
    return;
  }

  switch (schema.type) {
    case "object":
      if (!isJsonObject(value)) {
        pushIssue(issues, path, "invalidType");
        return;
      }
      validateObject(schema, value, path, issues);
      return;
    case "array":
      if (!Array.isArray(value)) {
        pushIssue(issues, path, "invalidType");
        return;
      }
      validateArray(schema, value, path, issues);
      return;
    case "string":
      if (typeof value !== "string") {
        pushIssue(issues, path, "invalidType");
        return;
      }
      validateString(schema, value, path, issues);
      return;
    case "boolean":
      if (typeof value !== "boolean") pushIssue(issues, path, "invalidType");
      return;
    case "number":
    case "integer":
      if (typeof value !== "number") {
        pushIssue(issues, path, "invalidType");
        return;
      }
      validateNumber(schema, value, path, issues);
      return;
    case "null":
      if (value !== null) pushIssue(issues, path, "invalidType");
      return;
    case undefined:
      if (schema.properties !== undefined) {
        if (!isJsonObject(value)) pushIssue(issues, path, "invalidType");
        else validateObject(schema, value, path, issues);
      } else if (schema.items !== undefined) {
        if (!Array.isArray(value)) pushIssue(issues, path, "invalidType");
        else validateArray(schema, value, path, issues);
      }
      return;
    default:
      pushIssue(issues, path, "invalid");
  }
}

/** Validate a configuration against the pack's JSON Schema. */
export function validateConfig(
  schema: JsonSchema,
  value: JsonValue | undefined,
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  validateValue(schema, value, [], issues);
  return issues;
}

function pruneValue(schema: JsonSchema, value: JsonValue): JsonValue {
  const discriminator = discriminatorOf(schema);
  if (discriminator !== undefined) {
    const branch = selectedBranch(discriminator, value);
    return branch === undefined ? value : pruneValue(branch.schema, value);
  }
  if (isJsonObject(value) && (schema.type === "object" || schema.properties !== undefined)) {
    const result: JsonObject = {};
    for (const [key, property] of Object.entries(schema.properties ?? {})) {
      const child = value[key];
      if (child === undefined) continue;
      const required = schema.required?.includes(key) ?? false;
      if (!required && property.default === undefined && child === "") continue;
      result[key] = pruneValue(property, child);
    }
    return result;
  }
  const items = schema.items;
  if (Array.isArray(value) && items !== undefined) {
    return value.map((item) => pruneValue(items, item));
  }
  return value;
}

/** Drop optional empty fields and unknown keys before sending a configuration to the API. */
export function prepareConfig(schema: JsonSchema, value: JsonObject): JsonObject {
  const result = pruneValue(schema, value);
  return isJsonObject(result) ? result : {};
}

/** A stable string key for an issue or field path (`"socialSecurity.kind"`). */
export function pathKey(path: readonly (string | number)[]): string {
  return path.map((segment) => String(segment)).join(".");
}

/** The first issue for each field path, for inline rendering. */
export function issuesByPath(
  issues: readonly ValidationIssue[],
): ReadonlyMap<string, ValidationIssue> {
  const result = new Map<string, ValidationIssue>();
  for (const issue of issues) {
    const key = pathKey(issue.path);
    if (!result.has(key)) result.set(key, issue);
  }
  return result;
}
