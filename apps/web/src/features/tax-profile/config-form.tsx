"use client";

import { Button, FormField, Input, Textarea } from "@fairhour/ui";
import { useTranslations } from "next-intl";

import {
  createDefaultValue,
  discriminatorOf,
  isJsonObject,
  issuesByPath,
  jsonEquals,
  pathKey,
  toJsonSchema,
  type JsonObject,
  type JsonSchema,
  type JsonValue,
  type ValidationIssue,
} from "./schema";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type TaxTranslator = ReturnType<typeof useTranslations>;

interface NodeProps {
  readonly schema: JsonSchema;
  readonly value: JsonValue | undefined;
  readonly path: readonly (string | number)[];
  readonly errors: ReadonlyMap<string, ValidationIssue>;
  readonly onChange: (value: JsonValue | undefined) => void;
  readonly disabled?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly labelOverride?: string | undefined;
}

function humanize(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim();
  return spaced === "" ? key : `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
}

function fieldLabel(t: TaxTranslator, path: readonly (string | number)[]): string {
  const last = path.at(-1);
  if (typeof last !== "string") return "";
  const key = `fields.${last}`;
  return t.has(key) ? t(key) : humanize(last);
}

function optionText(t: TaxTranslator, value: JsonValue): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const key = `options.${text}`;
  return t.has(key) ? t(key) : humanize(text);
}

function optionLabel(
  t: TaxTranslator,
  path: readonly (string | number)[],
  value: JsonValue,
): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const base = path.map(String).join(".");
  if (base !== "") {
    const key = `options.${base}.${text}`;
    if (t.has(key)) return t(key);
  }
  return optionText(t, value);
}

function issueText(t: TaxTranslator, issue: ValidationIssue): string {
  switch (issue.code) {
    case "required":
      return t("validation.required");
    case "invalidType":
      return t("validation.invalidType");
    case "invalidOption":
      return t("validation.invalidOption");
    case "pattern":
      return t("validation.pattern");
    case "tooShort":
      return t("validation.tooShort", { min: issue.params?.min ?? 0 });
    case "tooLong":
      return t("validation.tooLong", { max: issue.params?.max ?? 0 });
    case "tooManyItems":
      return t("validation.tooManyItems", { max: issue.params?.max ?? 0 });
    case "tooFewItems":
      return t("validation.tooFewItems", { min: issue.params?.min ?? 0 });
    case "belowMinimum":
      return t("validation.belowMinimum", { min: issue.params?.min ?? 0 });
    case "aboveMaximum":
      return t("validation.aboveMaximum", { max: issue.params?.max ?? 0 });
    case "notAllowed":
      return t("validation.notAllowed");
    case "invalid":
      return t("validation.invalid");
  }
}

function isComplex(schema: JsonSchema): boolean {
  return (
    schema.type === "object" ||
    schema.type === "array" ||
    schema.properties !== undefined ||
    discriminatorOf(schema) !== undefined
  );
}

function optionKey(value: JsonValue): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function FormError({ message }: { readonly message: string }) {
  return (
    <p role="alert" className="text-sm font-medium text-destructive">
      {message}
    </p>
  );
}

function StringNode({
  schema,
  value,
  path,
  errors,
  onChange,
  disabled,
  required,
  labelOverride,
}: NodeProps) {
  const t = useTranslations("taxProfile");
  const label = labelOverride ?? fieldLabel(t, path);
  const issue = errors.get(pathKey(path));
  const error = issue === undefined ? {} : { error: issueText(t, issue) };
  const current = typeof value === "string" ? value : "";
  const multiline = (schema.maxLength ?? 0) >= 200;

  function update(next: string): void {
    if (next === "" && !required && schema.default === undefined) onChange(undefined);
    else onChange(next);
  }

  return (
    <FormField label={label} {...error} required={required === true}>
      {multiline ? (
        <Textarea
          name={pathKey(path)}
          value={current}
          disabled={disabled}
          onChange={(event) => {
            update(event.target.value);
          }}
        />
      ) : (
        <Input
          name={pathKey(path)}
          value={current}
          disabled={disabled}
          onChange={(event) => {
            update(event.target.value);
          }}
        />
      )}
    </FormField>
  );
}

function NumberNode({
  schema,
  value,
  path,
  errors,
  onChange,
  disabled,
  required,
  labelOverride,
}: NodeProps) {
  const t = useTranslations("taxProfile");
  const label = labelOverride ?? fieldLabel(t, path);
  const issue = errors.get(pathKey(path));
  const error = issue === undefined ? {} : { error: issueText(t, issue) };
  const current = typeof value === "number" ? String(value) : "";

  return (
    <FormField label={label} {...error} required={required === true}>
      <Input
        name={pathKey(path)}
        type="number"
        value={current}
        disabled={disabled}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === "" && !required && schema.default === undefined) {
            onChange(undefined);
            return;
          }
          const parsed = Number(raw);
          onChange(raw === "" || Number.isNaN(parsed) ? undefined : parsed);
        }}
      />
    </FormField>
  );
}

function BooleanNode({
  value,
  path,
  errors,
  onChange,
  disabled,
  required,
  labelOverride,
}: NodeProps) {
  const t = useTranslations("taxProfile");
  const label = labelOverride ?? fieldLabel(t, path);
  const issue = errors.get(pathKey(path));
  const current = value === true;

  return (
    <div className="space-y-1">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name={pathKey(path)}
          checked={current}
          disabled={disabled}
          aria-required={required === true ? true : undefined}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
        <span>{label}</span>
      </label>
      {issue === undefined ? null : <FormError message={issueText(t, issue)} />}
    </div>
  );
}

function EnumNode({
  schema,
  value,
  path,
  errors,
  onChange,
  disabled,
  required,
  labelOverride,
}: NodeProps) {
  const t = useTranslations("taxProfile");
  const label = labelOverride ?? fieldLabel(t, path);
  const issue = errors.get(pathKey(path));
  const error = issue === undefined ? {} : { error: issueText(t, issue) };
  const options = schema.enum ?? [];
  const selected = options.find((option) => jsonEquals(option, value));

  return (
    <FormField label={label} {...error} required={required === true}>
      <select
        name={pathKey(path)}
        className={selectClassName}
        value={selected === undefined ? "" : optionKey(selected)}
        disabled={disabled}
        onChange={(event) => {
          const next = options.find((option) => optionKey(option) === event.target.value);
          if (next === undefined) onChange(undefined);
          else onChange(next);
        }}
      >
        {selected === undefined ? (
          <option value="" disabled>
            {t("selectOption")}
          </option>
        ) : null}
        {options.map((option) => (
          <option key={optionKey(option)} value={optionKey(option)}>
            {optionLabel(t, path, option)}
          </option>
        ))}
      </select>
    </FormField>
  );
}

function UnionNode({ schema, value, path, errors, onChange, disabled }: NodeProps) {
  const t = useTranslations("taxProfile");
  const discriminator = discriminatorOf(schema);
  if (discriminator === undefined) return null;

  const property = discriminator.property;
  const choices = discriminator.options;
  const current = isJsonObject(value) ? value : {};
  const selectedValue = current[property];
  const selected = choices.find((option) => jsonEquals(option.value, selectedValue));
  const root = path.length === 0;
  const labelPath = root ? [property] : path;
  const optionPath = root ? [property] : path;
  const label = fieldLabel(t, labelPath);
  const issue =
    errors.get(pathKey([...path, property])) ??
    errors.get(pathKey(path)) ??
    errors.get(pathKey(labelPath));
  const error = issue === undefined ? {} : { error: issueText(t, issue) };

  function select(valueKey: string): void {
    const option = choices.find((candidate) => optionKey(candidate.value) === valueKey);
    if (option === undefined) return;
    const next = createDefaultValue(option.schema);
    const base = isJsonObject(next) ? next : {};
    onChange({ ...base, [property]: option.value });
  }

  return (
    <div className="space-y-4">
      <FormField label={label} {...error} required>
        <select
          name={pathKey(labelPath)}
          className={selectClassName}
          value={selected === undefined ? "" : optionKey(selected.value)}
          disabled={disabled}
          onChange={(event) => {
            select(event.target.value);
          }}
        >
          {selected === undefined ? (
            <option value="" disabled>
              {t("selectOption")}
            </option>
          ) : null}
          {choices.map((option) => (
            <option key={optionKey(option.value)} value={optionKey(option.value)}>
              {optionLabel(t, optionPath, option.value)}
            </option>
          ))}
        </select>
      </FormField>

      {selected === undefined ? null : (
        <div className="space-y-4 border-l-2 border-border pl-4">
          <SchemaNode
            schema={selected.schema}
            value={current}
            path={path}
            errors={errors}
            onChange={onChange}
            disabled={disabled}
            required
          />
        </div>
      )}
    </div>
  );
}

function ArrayNode({ schema, value, path, errors, onChange, disabled }: NodeProps) {
  const t = useTranslations("taxProfile");
  const label = fieldLabel(t, path);
  const issue = errors.get(pathKey(path));
  const items = Array.isArray(value) ? value : [];
  const itemSchema = schema.items ?? { type: "string" };
  const atMaximum = schema.maxItems !== undefined && items.length >= schema.maxItems;

  function replace(next: readonly JsonValue[]): void {
    onChange([...next]);
  }

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-foreground">{label}</legend>
      {issue === undefined ? null : <FormError message={issueText(t, issue)} />}
      {items.map((item, index) => (
        <div key={index} className="flex items-start gap-2">
          <div className="flex-1">
            <SchemaNode
              schema={itemSchema}
              value={item}
              path={[...path, index]}
              errors={errors}
              labelOverride={`${label} ${String(index + 1)}`}
              disabled={disabled}
              onChange={(next) => {
                const copy = [...items];
                if (next === undefined) copy.splice(index, 1);
                else copy[index] = next;
                replace(copy);
              }}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => {
              replace(items.filter((_, itemIndex) => itemIndex !== index));
            }}
          >
            {t("removeItem", { field: label, index: index + 1 })}
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled === true || atMaximum}
        onClick={() => {
          const empty = createDefaultValue(itemSchema);
          replace([...items, empty ?? ""]);
        }}
      >
        {t("addItem", { field: label })}
      </Button>
    </fieldset>
  );
}

function ObjectFields({
  schema,
  value,
  path,
  errors,
  onChange,
  disabled,
}: {
  readonly schema: JsonSchema;
  readonly value: JsonObject;
  readonly path: readonly (string | number)[];
  readonly errors: ReadonlyMap<string, ValidationIssue>;
  readonly onChange: (value: JsonObject) => void;
  readonly disabled?: boolean | undefined;
}) {
  const t = useTranslations("taxProfile");

  function update(key: string, next: JsonValue | undefined): void {
    const copy: JsonObject = {};
    for (const [entryKey, entryValue] of Object.entries(value)) {
      if (entryKey === key) continue;
      copy[entryKey] = entryValue;
    }
    if (next !== undefined) copy[key] = next;
    onChange(copy);
  }

  return (
    <div className="space-y-4">
      {Object.entries(schema.properties ?? {})
        .filter(([, property]) => property.const === undefined)
        .map(([key, property]) => {
          const required = schema.required?.includes(key) ?? false;
          const always = required || property.default !== undefined;
          const childPath = [...path, key];
          const childValue = value[key];
          const label = fieldLabel(t, childPath);

          if (!always && isComplex(property)) {
            const present = childValue !== undefined;
            const issue = errors.get(pathKey(childPath));
            return (
              <div key={key} className="space-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={present}
                    disabled={disabled}
                    onChange={(event) => {
                      if (event.target.checked) {
                        const initial = createDefaultValue(property);
                        update(key, initial ?? {});
                      } else {
                        update(key, undefined);
                      }
                    }}
                  />
                  <span>{t("configureField", { field: label })}</span>
                </label>
                {issue === undefined ? null : <FormError message={issueText(t, issue)} />}
                {present ? (
                  <div className="space-y-4 border-l-2 border-border pl-4">
                    <SchemaNode
                      schema={property}
                      value={childValue}
                      path={childPath}
                      errors={errors}
                      onChange={(next) => {
                        update(key, next);
                      }}
                      disabled={disabled}
                    />
                  </div>
                ) : null}
              </div>
            );
          }

          if (
            isComplex(property) &&
            discriminatorOf(property) === undefined &&
            property.type !== "array"
          ) {
            return (
              <fieldset key={key} className="space-y-4 rounded-md border border-border p-4">
                <legend className="px-1 text-sm font-medium text-foreground">{label}</legend>
                <SchemaNode
                  schema={property}
                  value={childValue}
                  path={childPath}
                  errors={errors}
                  onChange={(next) => {
                    update(key, next);
                  }}
                  disabled={disabled}
                  required={required}
                />
              </fieldset>
            );
          }

          return (
            <SchemaNode
              key={key}
              schema={property}
              value={childValue}
              path={childPath}
              errors={errors}
              onChange={(next) => {
                update(key, next);
              }}
              disabled={disabled}
              required={required}
            />
          );
        })}
    </div>
  );
}

function SchemaNode(props: NodeProps) {
  const { schema, value, path, onChange, disabled } = props;
  if (discriminatorOf(schema) !== undefined) return <UnionNode {...props} />;
  if (schema.type === "object" || schema.properties !== undefined) {
    const object = isJsonObject(value) ? value : {};
    return (
      <ObjectFields
        schema={schema}
        value={object}
        path={path}
        errors={props.errors}
        onChange={(next) => {
          onChange(next);
        }}
        disabled={disabled}
      />
    );
  }
  if (schema.type === "array" || schema.items !== undefined) return <ArrayNode {...props} />;
  if (schema.enum !== undefined) return <EnumNode {...props} />;
  if (schema.type === "boolean") return <BooleanNode {...props} />;
  if (schema.type === "number" || schema.type === "integer") return <NumberNode {...props} />;
  if (schema.type === "string") return <StringNode {...props} />;
  return null;
}

export interface TaxConfigFormProps {
  readonly schema: unknown;
  readonly value: JsonObject;
  readonly issues: readonly ValidationIssue[];
  readonly onChange: (value: JsonObject) => void;
  readonly disabled?: boolean;
}

/**
 * The configuration form generated from a tax pack's JSON Schema: selects for enums and
 * discriminated unions, checkboxes for booleans, inputs for text and arrays, optional sections
 * behind a checkbox, and inline validation errors by field path.
 */
export function TaxConfigForm({
  schema,
  value,
  issues,
  onChange,
  disabled = false,
}: TaxConfigFormProps) {
  const parsedSchema = toJsonSchema(schema);
  const errors = issuesByPath(issues);
  return (
    <SchemaNode
      schema={parsedSchema}
      value={value}
      path={[]}
      errors={errors}
      onChange={(next) => {
        if (isJsonObject(next)) onChange(next);
      }}
      disabled={disabled}
      required
    />
  );
}
