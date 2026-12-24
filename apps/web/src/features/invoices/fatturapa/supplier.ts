import { z } from "zod";

/**
 * The supplier data needed by the FatturaPA generator. Workspace settings do not store the
 * issuer's fiscal identity yet, so the invoice screen keeps it in the browser and asks for the
 * missing details before the first download.
 */
export const supplierProfileSchema = z.object({
  vatId: z.string(),
  taxCode: z.string(),
  name: z.string(),
  surname: z.string(),
  street: z.string(),
  postalCode: z.string(),
  city: z.string(),
  province: z.string(),
  country: z.string(),
});

export type SupplierProfile = z.infer<typeof supplierProfileSchema>;

export type SupplierProfileField = keyof SupplierProfile;

export const SUPPLIER_STORAGE_KEY = "fairhour.fatturapa.supplier";

export const emptySupplierProfile: SupplierProfile = {
  vatId: "",
  taxCode: "",
  name: "",
  surname: "",
  street: "",
  postalCode: "",
  city: "",
  province: "",
  country: "IT",
};

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Read the stored supplier profile, falling back to an empty profile when absent or invalid. */
export function readSupplierProfile(): SupplierProfile {
  const store = storage();
  if (store === null) return emptySupplierProfile;
  try {
    const raw = store.getItem(SUPPLIER_STORAGE_KEY);
    if (raw === null) return emptySupplierProfile;
    const parsed = supplierProfileSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : emptySupplierProfile;
  } catch {
    return emptySupplierProfile;
  }
}

/** Persist the supplier profile in the browser; storage failures leave the form usable. */
export function writeSupplierProfile(profile: SupplierProfile): void {
  const store = storage();
  if (store === null) return;
  try {
    store.setItem(SUPPLIER_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Private mode or a full quota: the form still works for this download.
  }
}

function filled(value: string): boolean {
  return value.trim() !== "";
}

/** Whether every field the FatturaPA generator requires is present. */
export function isSupplierComplete(profile: SupplierProfile): boolean {
  const country = profile.country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return false;
  const base =
    filled(profile.vatId) &&
    filled(profile.name) &&
    filled(profile.street) &&
    filled(profile.postalCode) &&
    filled(profile.city);
  return base && (country !== "IT" || filled(profile.province));
}
