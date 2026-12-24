"use client";

import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@fairhour/ui";
import { useTranslations } from "next-intl";

import { formatMoneyAmount, trimDecimal } from "../clients/format";
import {
  componentTotalText,
  isKnownUnit,
  type ComputationView,
  type DraftLine,
  type FormattedInvoice,
  type TraceSource,
} from "./model";

export interface InvoiceResultsProps {
  readonly formatted: FormattedInvoice;
  readonly computation: ComputationView;
  readonly lines: readonly DraftLine[];
  readonly currency: string;
  readonly locale: string;
}

function SourceItem({
  source,
  fallback,
}: {
  readonly source: TraceSource;
  readonly fallback: string;
}) {
  const t = useTranslations("invoices.trace");
  return (
    <li className="space-y-0.5">
      <div className="flex flex-wrap items-center gap-2">
        {source.url === undefined ? (
          <span className="text-sm font-medium text-foreground">{source.title}</span>
        ) : (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-medium text-primary underline underline-offset-2 hover:text-primary/80"
          >
            {source.title}
          </a>
        )}
        <Badge variant={source.verification.status === "verified" ? "success" : "warning"}>
          {source.verification.status === "verified" ? t("verified") : t("toBeVerified")}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        {source.citation}
        {source.note === undefined ? null : ` — ${source.note}`}
      </p>
      {source.verification.status === "to-be-verified" ? (
        <p className="text-xs text-muted-foreground">{source.verification.reason}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {fallback} {source.verification.on}
        </p>
      )}
    </li>
  );
}

/** The computed invoice: amounts, lines, components, legal notes, trace and disclaimer. */
export function InvoiceResults({
  formatted,
  computation,
  lines,
  currency,
  locale,
}: InvoiceResultsProps) {
  const t = useTranslations("invoices");
  const computedLines = new Map(computation.lines.map((line) => [line.id, line]));
  const contributions = componentTotalText(computation, ["contribution", "surcharge"], locale);
  const stampDuty = componentTotalText(computation, ["stamp-duty"], locale);

  return (
    <div className="space-y-8">
      <section aria-labelledby="invoice-summary-heading" className="space-y-3">
        <h2 id="invoice-summary-heading" className="text-lg font-semibold">
          {t("summary.title")}
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("summary.label")}</TableHead>
              <TableHead className="text-right">{t("summary.amount")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>{t("summary.subtotal")}</TableCell>
              <TableCell className="text-right tabular-nums">{formatted.totals.subtotal}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t("summary.taxableBase")}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatted.totals.taxableBase}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t("summary.contributions")}</TableCell>
              <TableCell className="text-right tabular-nums">{contributions}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t("summary.vat")}</TableCell>
              <TableCell className="text-right tabular-nums">{formatted.totals.taxTotal}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t("summary.withholding")}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatted.totals.withholdingTotal}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t("summary.stampDuty")}</TableCell>
              <TableCell className="text-right tabular-nums">{stampDuty}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold">{t("summary.total")}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                {formatted.totals.total}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold">{t("summary.netPayable")}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                {formatted.totals.netPayable}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </section>

      <section aria-labelledby="invoice-lines-heading" className="space-y-3">
        <header className="space-y-1">
          <h2 id="invoice-lines-heading" className="text-lg font-semibold">
            {t("lines.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("lines.description")}</p>
        </header>
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("lines.empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("lines.descriptionColumn")}</TableHead>
                <TableHead className="text-right">{t("lines.quantity")}</TableHead>
                <TableHead className="text-right">{t("lines.unitPrice")}</TableHead>
                <TableHead className="text-right">{t("lines.net")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line) => {
                const computed = computedLines.get(line.id);
                const unit = isKnownUnit(line.unit) ? t(`units.${line.unit}`) : line.unit;
                return (
                  <TableRow key={line.id}>
                    <TableCell className="font-medium">{line.description}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {trimDecimal(line.quantity)} {unit}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoneyAmount(line.unitPrice, currency, locale)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {computed === undefined
                        ? t("emptyValue")
                        : formatMoneyAmount(computed.net, currency, locale)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>

      {formatted.components.length === 0 ? null : (
        <section aria-labelledby="invoice-components-heading" className="space-y-3">
          <header className="space-y-1">
            <h2 id="invoice-components-heading" className="text-lg font-semibold">
              {t("components.title")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("components.description")}</p>
          </header>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("components.label")}</TableHead>
                <TableHead className="text-right">{t("components.base")}</TableHead>
                <TableHead className="text-right">{t("components.rate")}</TableHead>
                <TableHead className="text-right">{t("components.amount")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {formatted.components.map((component) => (
                <TableRow key={component.id}>
                  <TableCell className="font-medium">{component.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{component.base}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {component.rate ?? t("emptyValue")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{component.amount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      {formatted.vatSummary.length === 0 ? null : (
        <section aria-labelledby="invoice-vat-heading" className="space-y-3">
          <h2 id="invoice-vat-heading" className="text-lg font-semibold">
            {t("vatSummary.title")}
          </h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("vatSummary.group")}</TableHead>
                <TableHead>{t("vatSummary.reference")}</TableHead>
                <TableHead className="text-right">{t("vatSummary.base")}</TableHead>
                <TableHead className="text-right">{t("vatSummary.tax")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {formatted.vatSummary.map((entry) => (
                <TableRow key={entry.groupId}>
                  <TableCell className="font-medium">{entry.label}</TableCell>
                  <TableCell>{entry.reference ?? t("emptyValue")}</TableCell>
                  <TableCell className="text-right tabular-nums">{entry.base}</TableCell>
                  <TableCell className="text-right tabular-nums">{entry.tax}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      {formatted.warnings.length === 0 ? null : (
        <section aria-labelledby="invoice-warnings-heading" className="space-y-2">
          <h2 id="invoice-warnings-heading" className="text-lg font-semibold">
            {t("warnings.title")}
          </h2>
          <ul className="space-y-2">
            {formatted.warnings.map((warning, index) => (
              <li key={`${warning.code}-${index}`} className="flex items-start gap-2 text-sm">
                <Badge variant={warning.severity === "warning" ? "warning" : "info"}>
                  {t(`warnings.severity.${warning.severity}`)}
                </Badge>
                <span>{warning.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {formatted.legalNotes.length === 0 ? null : (
        <section aria-labelledby="invoice-legal-notes-heading" className="space-y-2">
          <h2 id="invoice-legal-notes-heading" className="text-lg font-semibold">
            {t("legalNotes.title")}
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {formatted.legalNotes.map((note) => (
              <li key={note.id}>{note.text}</li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="invoice-trace-heading" className="space-y-3">
        <header className="space-y-1">
          <h2 id="invoice-trace-heading" className="text-lg font-semibold">
            {t("trace.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("trace.description")}</p>
        </header>
        <ol className="space-y-4">
          {formatted.trace.map((step) => (
            <li key={step.step} className="space-y-2 rounded-md border border-border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-foreground">
                  <span className="mr-2 text-muted-foreground">{step.step}.</span>
                  {step.ruleTitle === undefined ? null : `${step.ruleTitle}: `}
                  {step.text}
                </p>
                {step.amount === undefined ? null : (
                  <p className="text-sm font-semibold tabular-nums">{step.amount}</p>
                )}
              </div>
              {step.formula === undefined ? null : (
                <p className="text-sm text-muted-foreground">{step.formula}</p>
              )}
              {step.sources.length === 0 ? null : (
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t("trace.sources")}
                  </p>
                  <ul className="space-y-2">
                    {step.sources.map((source, index) => (
                      <SourceItem
                        key={`${source.id}-${index}`}
                        source={source}
                        fallback={t("trace.verifiedOn")}
                      />
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>

      <aside
        aria-labelledby="invoice-disclaimer-heading"
        role="note"
        className="space-y-1 rounded-md border border-border bg-muted/40 p-4"
      >
        <h2 id="invoice-disclaimer-heading" className="text-sm font-semibold">
          {t("disclaimer.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{formatted.disclaimer}</p>
      </aside>
    </div>
  );
}
