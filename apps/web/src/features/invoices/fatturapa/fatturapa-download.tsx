"use client";

import { Button, FormField, Input } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  buildFatturaPaDocument,
  type FatturaPaCustomerSource,
  type FatturaPaDocumentError,
  type FatturaPaTaxProfileSource,
} from "./build";
import { downloadXml } from "./download";
import { progressiveInvio } from "./identifiers";
import {
  isSupplierComplete,
  readSupplierProfile,
  writeSupplierProfile,
  type SupplierProfile,
  type SupplierProfileField,
} from "./supplier";

/** The saved invoice parts needed to download its FatturaPA XML. */
export interface FatturaPaSavedInvoice {
  readonly id: string;
  readonly number: string | null;
  readonly numberSequence: number | null;
  readonly computation: Readonly<Record<string, unknown>>;
}

export interface FatturaPaDownloadProps {
  readonly client: FatturaPaCustomerSource | undefined;
  readonly profile: FatturaPaTaxProfileSource | undefined;
  readonly saved: FatturaPaSavedInvoice | null;
}

const SUPPLIER_FIELDS: readonly {
  readonly field: SupplierProfileField;
  readonly required: boolean;
  readonly autoComplete?: string;
}[] = [
  { field: "vatId", required: true },
  { field: "taxCode", required: false },
  { field: "name", required: true },
  { field: "surname", required: false },
  { field: "street", required: true, autoComplete: "address-line1" },
  { field: "postalCode", required: true, autoComplete: "postal-code" },
  { field: "city", required: true, autoComplete: "address-level2" },
  { field: "province", required: false, autoComplete: "address-level1" },
  { field: "country", required: true, autoComplete: "country" },
];

function progressiveFor(saved: FatturaPaSavedInvoice): string {
  const sequence = saved.numberSequence ?? 1;
  return progressiveInvio(sequence > 0 ? sequence : 1);
}

/**
 * Download the invoice as FatturaPA FPR12 XML with the SdI file name
 * `IT<VAT>_<progressive>.xml`. The issuer's fiscal details are asked once and kept in the
 * browser until workspace settings store them.
 */
export function FatturaPaDownload({ client, profile, saved }: FatturaPaDownloadProps) {
  const t = useTranslations("invoices.fatturapa");
  const [supplier, setSupplier] = useState<SupplierProfile>(() => readSupplierProfile());
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [error, setError] = useState<FatturaPaDocumentError | null>(null);

  function updateSupplier(field: SupplierProfileField, value: string): void {
    const next = { ...supplier, [field]: value };
    setSupplier(next);
    writeSupplierProfile(next);
    setError(null);
  }

  function handleDownload(): void {
    if (saved === null) return;
    const result = buildFatturaPaDocument({
      computation: saved.computation,
      client,
      supplier,
      profile,
      number: saved.number ?? saved.id,
      progressive: progressiveFor(saved),
    });
    if (!result.ok) {
      setError(result.error);
      if (result.error === "incomplete-supplier") setSupplierOpen(true);
      return;
    }
    setError(null);
    downloadXml(result.xml, result.fileName);
  }

  const ready = saved !== null && profile !== undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={!ready} onClick={handleDownload}>
          {t("download")}
        </Button>
        {saved === null ? <p className="text-sm text-muted-foreground">{t("saveFirst")}</p> : null}
        {error === null ? null : (
          <p role="alert" className="text-sm font-medium text-destructive">
            {t(`errors.${error}`)}
          </p>
        )}
      </div>

      <details
        className="rounded-lg border border-border bg-card p-4"
        open={supplierOpen}
        onToggle={(event) => {
          setSupplierOpen(event.currentTarget.open);
        }}
      >
        <summary className="cursor-pointer text-sm font-medium">
          {isSupplierComplete(supplier) ? t("supplier.title") : t("supplier.missingTitle")}
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">{t("supplier.description")}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SUPPLIER_FIELDS.map(({ field, required, autoComplete }) => (
              <FormField key={field} label={t(`supplier.${field}`)} required={required}>
                <Input
                  name={`fatturapa-supplier-${field}`}
                  value={supplier[field]}
                  autoComplete={autoComplete}
                  onChange={(event) => {
                    updateSupplier(field, event.target.value);
                  }}
                />
              </FormField>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}
