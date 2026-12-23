"use client";

import {
  DurationText,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@fairhour/ui";
import { useTranslations } from "next-intl";

import type { ReportGroupBy } from "./filters";
import { formatAmountDto, formatGroupLabel } from "./totals";
import type { ReportGroupDto } from "./types";

export interface ReportTableProps {
  readonly groups: readonly ReportGroupDto[];
  readonly groupBy: ReportGroupBy;
  readonly locale: string;
}

/** The grouped report rows with hours, billable hours and exact amounts per currency. */
export function ReportTable({ groups, groupBy, locale }: ReportTableProps) {
  const t = useTranslations("reports");

  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">{t("table.title")}</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("columns.group")}</TableHead>
            <TableHead className="text-right">{t("columns.hours")}</TableHead>
            <TableHead className="text-right">{t("columns.billableHours")}</TableHead>
            <TableHead>{t("columns.amounts")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => (
            <TableRow key={group.key}>
              <TableCell className="font-medium">
                {formatGroupLabel(group, groupBy, locale, t("groupNames.unassigned"))}
              </TableCell>
              <TableCell className="text-right">
                <DurationText seconds={BigInt(group.seconds)} />
              </TableCell>
              <TableCell className="text-right">
                <DurationText seconds={BigInt(group.billableSeconds)} />
              </TableCell>
              <TableCell>
                {group.amounts.length === 0 ? (
                  <span className="text-muted-foreground">{t("columns.none")}</span>
                ) : (
                  <ul className="space-y-0.5">
                    {group.amounts.map((amount) => (
                      <li key={amount.currency}>{formatAmountDto(amount, locale)}</li>
                    ))}
                  </ul>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
