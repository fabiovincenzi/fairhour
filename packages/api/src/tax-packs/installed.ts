import { genericPack } from "@fairhour/tax-pack-generic";
import { itPack } from "@fairhour/tax-pack-it";
import { TaxPackRegistry } from "./registry";

/**
 * The packs shipped with Fairhour: Italy (`it`) and the configurable generic pack (`generic`).
 * The template pack is deliberately absent and cannot be registered (see {@link TaxPackRegistry}).
 */
export function createInstalledTaxPackRegistry(): TaxPackRegistry {
  return new TaxPackRegistry().register(itPack).register(genericPack);
}

/** The registry the API reads from. */
export const taxPackRegistry = createInstalledTaxPackRegistry();
