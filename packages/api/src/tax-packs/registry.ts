import {
  PACK_ID_PATTERN,
  formatMessage,
  formatTrace,
  message,
  toPackHandle,
  type CountryCode,
  type FormattedTraceStep,
  type InvoiceComputation,
  type JsonValue,
  type LocaleTag,
  type PackFacts,
  type PackHandle,
  type PackMeta,
  type TaxPack,
} from "@fairhour/tax-core";
import type * as z from "zod";

/**
 * The reserved id of `@fairhour/tax-pack-template` (`meta.id === "xx"`). Packs are copied from
 * it, but it is a developer aid for the fictional Exampleland, never a country users can pick.
 */
export const TEMPLATE_PACK_ID = "xx";

/** Thrown when a pack with the template's reserved id is registered (see {@link TEMPLATE_PACK_ID}). */
export class TemplatePackError extends Error {
  constructor(id: string) {
    super(`The template pack "${id}" cannot be registered`);
    this.name = "TemplatePackError";
  }
}

/** A registered pack: metadata, the zod configuration schema and its type-erased runtime handle. */
export interface RegisteredTaxPack {
  readonly meta: PackMeta;
  readonly configSchema: z.ZodType;
  readonly handle: PackHandle;
  /** Formats the explanation trace of a computation with the pack's rules and message catalogs. */
  readonly trace: (
    computation: InvoiceComputation,
    locale: LocaleTag,
  ) => readonly FormattedTraceStep[];
}

/** What `taxPacks.list` returns for one pack, with the name and description in the request locale. */
export interface TaxPackSummary {
  readonly id: string;
  readonly countries: readonly CountryCode[] | "any";
  readonly name: string;
  readonly description: string;
}

/** What `taxPacks.describe` returns: a summary plus the JSON Schema that generates the settings form. */
export interface TaxPackDescription extends TaxPackSummary {
  readonly locales: readonly LocaleTag[];
  readonly configJsonSchema: Readonly<Record<string, JsonValue>>;
}

/**
 * The type-erased registry of installed packs (design 4.6). Packs are registered once, by id; the
 * template is refused by id so it can never reach the settings form. Names and descriptions are
 * localized on read through the pack's own message catalogs, falling back to English.
 */
export class TaxPackRegistry {
  readonly #packs = new Map<string, RegisteredTaxPack>();

  /** Register an installed pack. @throws TemplatePackError, TypeError or Error on a conflict. */
  register<C, P, F extends PackFacts, O>(pack: TaxPack<C, P, F, O>): this {
    const { id } = pack.meta;
    if (id === TEMPLATE_PACK_ID) throw new TemplatePackError(id);
    if (!PACK_ID_PATTERN.test(id)) throw new TypeError(`Invalid tax pack id "${id}"`);
    if (this.#packs.has(id)) throw new Error(`Tax pack "${id}" is already registered`);

    this.#packs.set(
      id,
      Object.freeze({
        meta: pack.meta,
        configSchema: pack.configSchema,
        handle: toPackHandle(pack),
        trace: (computation: InvoiceComputation, locale: LocaleTag) =>
          formatTrace(computation, pack, locale),
      }),
    );
    return this;
  }

  /** The registered ids, in registration order. */
  get ids(): readonly string[] {
    return [...this.#packs.keys()];
  }

  /** The registered pack with `id`, or undefined. */
  get(id: string): RegisteredTaxPack | undefined {
    return this.#packs.get(id);
  }

  /** One summary per registered pack, with `name` and `description` localized to `locale`. */
  list(locale: LocaleTag = "en"): readonly TaxPackSummary[] {
    return [...this.#packs.values()].map((entry) => this.#summary(entry, locale));
  }

  /** The full description of `id`, or undefined when no such pack is registered. */
  describe(id: string, locale: LocaleTag = "en"): TaxPackDescription | undefined {
    const entry = this.#packs.get(id);
    if (entry === undefined) return undefined;
    return Object.freeze({
      ...this.#summary(entry, locale),
      locales: [...entry.meta.locales],
      configJsonSchema: entry.handle.configJsonSchema,
    });
  }

  #summary(entry: RegisteredTaxPack, locale: LocaleTag): TaxPackSummary {
    return Object.freeze({
      id: entry.meta.id,
      countries: entry.meta.countries,
      name: formatMessage(message("meta.name"), entry.handle.messages, locale),
      description: formatMessage(message("meta.description"), entry.handle.messages, locale),
    });
  }
}
