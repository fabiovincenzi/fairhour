import { budgetStatus, effectiveHourlyRate, localDateOf, type BudgetStatus } from "@fairhour/core";
import {
  CURRENCY_CODES,
  assertCurrencyCode,
  decimal,
  minorUnitExponent,
  money,
  type CurrencyCode,
  type Decimal,
  type Money,
} from "@fairhour/money";
import { and, asc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { budgets } from "../schema/budgets.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type { BudgetKind } from "./budgets.ts";
import type { Id, IsoInstant, LocalDate, UserId } from "./context.ts";

/** The dimensions a report can be grouped by. Time dimensions use the user's time zone. */
export const reportGroupBySchema = z.enum([
  "day",
  "week",
  "month",
  "client",
  "project",
  "task",
  "tag",
  "member",
]);

export type ReportGroupBy = z.infer<typeof reportGroupBySchema>;

export interface ReportFilter {
  readonly from: LocalDate;
  /** Inclusive last local date. */
  readonly to: LocalDate;
  /** IANA time zone in which local dates and periods are measured. */
  readonly timeZone: string;
  readonly clientId?: Id;
  readonly projectId?: Id;
  readonly taskId?: Id;
  readonly tagIds?: readonly Id[];
  readonly userId?: UserId;
  readonly billable?: boolean;
}

export interface ReportQuery extends ReportFilter {
  readonly groupBy: ReportGroupBy;
}

/** One group of a report: exact seconds plus billable amounts per currency. */
export interface ReportGroup {
  /** Local date/week/month, id, or `"unassigned"` for entries without the dimension. */
  readonly key: string;
  /** Display name for named dimensions; `null` for time dimensions and unassigned groups. */
  readonly label: string | null;
  readonly seconds: bigint;
  readonly billableSeconds: bigint;
  /** Sums of bigint minor units, one per currency encountered (never converted). */
  readonly amounts: readonly Money[];
}

/** Revenue per hour for one currency over the filtered entries. */
export interface EffectiveRate {
  readonly currency: CurrencyCode;
  /** Billable tracked seconds behind the amount. */
  readonly seconds: bigint;
  readonly amount: Money;
  /** Effective hourly rate rounded to the currency's minor units; `null` when no time. */
  readonly rate: Money | null;
}

export interface ReportBudgetBurnQuery {
  readonly from: LocalDate;
  readonly to: LocalDate;
  readonly timeZone: string;
  readonly projectId?: Id;
}

/** A project budget and its consumption inside the report period. */
export interface BudgetBurn {
  readonly budgetId: Id;
  readonly projectId: Id;
  readonly kind: BudgetKind;
  readonly thresholds: readonly Decimal[];
  readonly budgetSeconds: bigint | null;
  readonly budgetAmount: Money | null;
  readonly consumedSeconds: bigint;
  readonly consumedAmount: Money | null;
  /** Tracked seconds are always reported; amounts in other currencies are never converted. */
  readonly otherAmounts: readonly Money[];
  readonly remainingSeconds: bigint | null;
  readonly remainingAmount: Money | null;
  readonly ratio: Decimal;
  readonly crossed: readonly Decimal[];
  /** The full `budgetStatus` result, for callers that want the discriminated union. */
  readonly status: BudgetStatus;
}

const ANY_INSTANT: IsoInstant = "1970-01-01T00:00:00Z";
const integerStringSchema = z.string().regex(/^-?\d+$/, "Expected a whole number");

const reportFilterFields = {
  from: z.iso.date(),
  to: z.iso.date(),
  timeZone: z.string().min(1).max(64),
  clientId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  taskId: z.uuid().optional(),
  tagIds: z.array(z.uuid()).max(200).optional(),
  userId: z.string().min(1).optional(),
  billable: z.boolean().optional(),
};

function refineRange(
  value: { readonly from: string; readonly to: string },
  ctx: z.RefinementCtx,
): void {
  if (value.from > value.to) {
    ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
  }
}

const reportFilterSchema = z.object(reportFilterFields).strict().superRefine(refineRange);

const reportQuerySchema = z
  .object({ ...reportFilterFields, groupBy: reportGroupBySchema })
  .strict()
  .superRefine(refineRange);

const budgetBurnQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    timeZone: z.string().min(1).max(64),
    projectId: z.uuid().optional(),
  })
  .strict()
  .superRefine(refineRange);

interface ParsedReportFilter {
  readonly from: LocalDate;
  readonly to: LocalDate;
  readonly timeZone: string;
  readonly clientId?: Id;
  readonly projectId?: Id;
  readonly taskId?: Id;
  readonly tagIds: readonly Id[];
  readonly userId?: UserId;
  readonly billable?: boolean;
}

function validateFilter(filter: {
  readonly from: string;
  readonly to: string;
  readonly timeZone: string;
  readonly clientId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly taskId?: string | undefined;
  readonly tagIds?: readonly string[] | undefined;
  readonly userId?: string | undefined;
  readonly billable?: boolean | undefined;
}): ParsedReportFilter {
  localDateOf(ANY_INSTANT, filter.timeZone);
  return {
    from: filter.from,
    to: filter.to,
    timeZone: filter.timeZone,
    ...(filter.clientId === undefined ? {} : { clientId: filter.clientId }),
    ...(filter.projectId === undefined ? {} : { projectId: filter.projectId }),
    ...(filter.taskId === undefined ? {} : { taskId: filter.taskId }),
    tagIds: [...new Set(filter.tagIds ?? [])],
    ...(filter.userId === undefined ? {} : { userId: filter.userId }),
    ...(filter.billable === undefined ? {} : { billable: filter.billable }),
  };
}

function filterConditions(filter: ParsedReportFilter, workspaceId: Id): SQL[] {
  const conditions: SQL[] = [
    sql`te.workspace_id = ${workspaceId}`,
    sql`te.deleted_at is null`,
    sql`te.started_at < (((${filter.to}::date + 1)::timestamp) at time zone ${filter.timeZone})`,
    sql`coalesce(te.ended_at, te.started_at + make_interval(secs => te.duration_seconds::double precision)) > (((${filter.from}::date)::timestamp) at time zone ${filter.timeZone})`,
  ];
  if (filter.clientId !== undefined) conditions.push(sql`p.client_id = ${filter.clientId}`);
  if (filter.projectId !== undefined) conditions.push(sql`te.project_id = ${filter.projectId}`);
  if (filter.taskId !== undefined) conditions.push(sql`te.task_id = ${filter.taskId}`);
  if (filter.userId !== undefined) conditions.push(sql`te.user_id = ${filter.userId}`);
  if (filter.billable !== undefined) conditions.push(sql`te.billable = ${filter.billable}`);
  if (filter.tagIds.length > 0) {
    const placeholders = sql.join(
      filter.tagIds.map((tagId) => sql`${tagId}::uuid`),
      sql`, `,
    );
    conditions.push(
      sql`(
        select count(distinct tet_filter.tag_id)
        from time_entry_tags tet_filter
        where tet_filter.workspace_id = te.workspace_id
          and tet_filter.time_entry_id = te.id
          and tet_filter.tag_id in (${placeholders})
      ) = ${filter.tagIds.length}::int`,
    );
  }
  return conditions;
}

function currencyFactorValues(): SQL {
  return sql.join(
    CURRENCY_CODES.map((code) => {
      const factor = 10n ** BigInt(minorUnitExponent(code));
      return sql`(${code}::text, ${factor.toString()}::numeric)`;
    }),
    sql`, `,
  );
}

/**
 * Common CTEs of every report query. Period filters and grouping use local dates in `timeZone`;
 * entries spanning local midnight are split into one slice per local day. Rates resolve at task,
 * project, client and workspace level (per hour for hourly projects, per day for day-rate ones),
 * and each slice carries its exact billable amount in the currency's minor units.
 */
function pricedCtes(filter: ParsedReportFilter, workspaceId: Id): SQL {
  const where = sql.join(filterConditions(filter, workspaceId), sql` and `);
  return sql`
    currency_factors(currency, factor) as (
      values ${currencyFactorValues()}
    ),
    filtered as (
      select
        te.id,
        te.workspace_id,
        te.user_id,
        te.project_id,
        te.task_id,
        te.billable,
        te.started_at,
        coalesce(
          te.ended_at,
          te.started_at + make_interval(secs => te.duration_seconds::double precision)
        ) as effective_end,
        p.client_id,
        p.name as project_name,
        p.billing_mode,
        p.half_day_max_hours
      from time_entries te
      left join projects p
        on p.workspace_id = te.workspace_id
        and p.id = te.project_id
      where ${where}
    ),
    segments as (
      select
        f.*,
        d.local_date,
        case
          when f.billing_mode = 'day-rate' then f.started_at
          else greatest(f.started_at, d.day_start)
        end as slice_start,
        case
          when f.billing_mode = 'day-rate' then f.effective_end
          else least(f.effective_end, d.day_end)
        end as slice_end
      from filtered f
      cross join lateral (
        select
          gs::date as local_date,
          (gs::date::timestamp at time zone ${filter.timeZone}) as day_start,
          ((gs::date + 1)::timestamp at time zone ${filter.timeZone}) as day_end
        from generate_series(
          (f.started_at at time zone ${filter.timeZone})::date,
          case
            when f.billing_mode = 'day-rate'
              then (f.started_at at time zone ${filter.timeZone})::date
            else (f.effective_end at time zone ${filter.timeZone})::date
          end,
          interval '1 day'
        ) as gs
      ) d
    ),
    slices as (
      select
        s.*,
        floor(extract(epoch from (s.slice_end - s.slice_start)))::bigint as seconds
      from segments s
      where s.slice_end > s.slice_start
        and s.slice_start >= (((${filter.from}::date)::timestamp) at time zone ${filter.timeZone})
        and s.slice_start < ((((${filter.to}::date + 1))::timestamp) at time zone ${filter.timeZone})
    ),
    rates_resolved as (
      select
        s.*,
        r.amount as rate_amount,
        r.currency as rate_currency,
        r.unit as rate_unit
      from slices s
      left join lateral (
        select r.amount, r.currency, r.unit
        from rates r
        where r.workspace_id = ${workspaceId}
          and r.archived_at is null
          and (s.billing_mode is null or s.billing_mode <> 'fixed')
          and r.unit = case when s.billing_mode = 'day-rate' then 'day' else 'hour' end
          and (
            (r.scope = 'task' and s.task_id is not null and r.task_id = s.task_id)
            or (r.scope = 'project' and s.project_id is not null and r.project_id = s.project_id)
            or (r.scope = 'client' and s.client_id is not null and r.client_id = s.client_id)
            or r.scope = 'workspace'
          )
        order by case r.scope
          when 'task' then 1
          when 'project' then 2
          when 'client' then 3
          else 4
        end
        limit 1
      ) r on true
    ),
    priced as (
      select
        r.*,
        case
          when r.rate_currency is null then null
          when not r.billable then null
          when r.billing_mode = 'day-rate' then
            round(
              r.rate_amount * cf.factor
              * (
                case
                  when r.day_billable_seconds > 0
                    and r.day_billable_seconds <= r.half_day_max_hours * 3600 then 0.5
                  when r.day_billable_seconds > 0 then 1
                  else 0
                end
              )
              * r.seconds::numeric / nullif(r.day_billable_seconds, 0)
            )::bigint
          else round(r.rate_amount * cf.factor * r.seconds::numeric / 3600)::bigint
        end as amount_minor
      from (
        select
          rr.*,
          sum(case when rr.billable then rr.seconds else 0 end)
            over (partition by rr.project_id, rr.local_date) as day_billable_seconds
        from rates_resolved rr
      ) r
      left join currency_factors cf
        on cf.currency = r.rate_currency
    )
  `;
}

interface GroupSpec {
  readonly key: SQL;
  readonly label: SQL;
  readonly joins: SQL;
}

function groupSpec(groupBy: ReportGroupBy): GroupSpec {
  switch (groupBy) {
    case "day":
      return {
        key: sql`to_char(s.local_date, 'YYYY-MM-DD')`,
        label: sql`null::text`,
        joins: sql``,
      };
    case "week":
      return {
        key: sql`to_char(s.local_date, 'IYYY-"W"IW')`,
        label: sql`null::text`,
        joins: sql``,
      };
    case "month":
      return {
        key: sql`to_char(s.local_date, 'YYYY-MM')`,
        label: sql`null::text`,
        joins: sql``,
      };
    case "client":
      return {
        key: sql`coalesce(c.id::text, 'unassigned')`,
        label: sql`min(c.name)`,
        joins: sql`left join clients c on c.workspace_id = s.workspace_id and c.id = s.client_id`,
      };
    case "project":
      return {
        key: sql`coalesce(s.project_id::text, 'unassigned')`,
        label: sql`min(s.project_name)`,
        joins: sql``,
      };
    case "task":
      return {
        key: sql`coalesce(t.id::text, 'unassigned')`,
        label: sql`min(t.name)`,
        joins: sql`left join tasks t on t.workspace_id = s.workspace_id and t.id = s.task_id`,
      };
    case "tag":
      return {
        key: sql`coalesce(tg.id::text, 'unassigned')`,
        label: sql`min(tg.name)`,
        joins: sql`left join time_entry_tags tet on tet.workspace_id = s.workspace_id and tet.time_entry_id = s.id
          left join tags tg on tg.workspace_id = s.workspace_id and tg.id = tet.tag_id`,
      };
    case "member":
      return {
        key: sql`s.user_id`,
        label: sql`min(u.name)`,
        joins: sql`left join users u on u.id = s.user_id`,
      };
  }
}

const hoursRowSchema = z.object({
  group_key: z.string(),
  group_label: z.string().nullable(),
  seconds: integerStringSchema,
  billable_seconds: integerStringSchema,
});

const amountRowSchema = z.object({
  group_key: z.string(),
  currency: z.string(),
  amount_minor: integerStringSchema,
});

const effectiveRateRowSchema = z.object({
  currency: z.string(),
  seconds: integerStringSchema,
  amount_minor: integerStringSchema,
});

/**
 * Group tracked hours and billable amounts of one workspace by day, week, month, client, project,
 * task, tag or member. Exported separately from {@link ReportsRepository} for public read-only
 * paths (share links) that know the workspace but act without a membership context.
 */
export async function aggregateReports(
  db: Queryable,
  workspaceId: Id,
  input: ReportQuery,
): Promise<readonly ReportGroup[]> {
  const parsed = reportQuerySchema.parse(input);
  const filter = validateFilter(parsed);
  const spec = groupSpec(parsed.groupBy);
  const ctes = pricedCtes(filter, workspaceId);

  const hoursRows = hoursRowSchema.array().parse(
    await db.execute(sql`
      with ${ctes}
      select
        ${spec.key} as group_key,
        ${spec.label} as group_label,
        sum(s.seconds)::bigint as seconds,
        sum(case when s.billable then s.seconds else 0 end)::bigint as billable_seconds
      from priced s
      ${spec.joins}
      group by 1
      order by 1
    `),
  );
  const amountRows = amountRowSchema.array().parse(
    await db.execute(sql`
      with ${ctes}
      select
        ${spec.key} as group_key,
        s.rate_currency as currency,
        sum(s.amount_minor)::bigint as amount_minor
      from priced s
      ${spec.joins}
      where s.amount_minor is not null
      group by 1, 2
      order by 1, 2
    `),
  );

  const amountsByKey = new Map<string, Money[]>();
  for (const row of amountRows) {
    const list = amountsByKey.get(row.group_key) ?? [];
    list.push(money(BigInt(row.amount_minor), assertCurrencyCode(row.currency)));
    amountsByKey.set(row.group_key, list);
  }
  return hoursRows.map((row) => ({
    key: row.group_key,
    label: row.group_label,
    seconds: BigInt(row.seconds),
    billableSeconds: BigInt(row.billable_seconds),
    amounts: amountsByKey.get(row.group_key) ?? [],
  }));
}

/** SQL aggregations for reports, grouped in the user's time zone with exact money totals. */
export class ReportsRepository extends WorkspaceRepository {
  /** Group tracked hours and billable amounts by day, week, month, client, project, task, tag or member. */
  aggregate(input: ReportQuery): Promise<readonly ReportGroup[]> {
    return aggregateReports(this.db, this.ctx.workspaceId, input);
  }

  /** @see {@link aggregate} */
  report(input: ReportQuery): Promise<readonly ReportGroup[]> {
    return this.aggregate(input);
  }

  private by(groupBy: ReportGroupBy, input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.aggregate({ ...input, groupBy });
  }

  byDay(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("day", input);
  }

  byWeek(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("week", input);
  }

  byMonth(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("month", input);
  }

  byClient(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("client", input);
  }

  byProject(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("project", input);
  }

  byTask(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("task", input);
  }

  byTag(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("tag", input);
  }

  byMember(input: ReportFilter): Promise<readonly ReportGroup[]> {
    return this.by("member", input);
  }

  /** Effective hourly rate per currency: billable amount divided by billable hours (half up). */
  async effectiveRate(input: ReportFilter): Promise<readonly EffectiveRate[]> {
    const parsed = reportFilterSchema.parse(input);
    const filter = validateFilter(parsed);
    const rows = effectiveRateRowSchema.array().parse(
      await this.db.execute(sql`
        with ${pricedCtes(filter, this.ctx.workspaceId)}
        select
          s.rate_currency as currency,
          sum(s.seconds)::bigint as seconds,
          sum(s.amount_minor)::bigint as amount_minor
        from priced s
        where s.amount_minor is not null
        group by s.rate_currency
        order by s.rate_currency
      `),
    );
    return rows.map((row) => {
      const currency = assertCurrencyCode(row.currency);
      const seconds = BigInt(row.seconds);
      const amount = money(BigInt(row.amount_minor), currency);
      return {
        currency,
        seconds,
        amount,
        rate: effectiveHourlyRate(amount, seconds, "halfUp"),
      };
    });
  }

  /** Active project budgets with their hours or money burn during the period. */
  async budgetBurn(input: ReportBudgetBurnQuery): Promise<readonly BudgetBurn[]> {
    const parsed = budgetBurnQuerySchema.parse(input);
    localDateOf(ANY_INSTANT, parsed.timeZone);
    const conditions: SQL[] = [
      eq(budgets.workspaceId, this.ctx.workspaceId),
      isNull(budgets.archivedAt),
    ];
    if (parsed.projectId !== undefined) conditions.push(eq(budgets.projectId, parsed.projectId));
    const rows = await this.db
      .select()
      .from(budgets)
      .where(and(...conditions))
      .orderBy(asc(budgets.id));
    if (rows.length === 0) return [];

    const groups = await this.aggregate({
      from: parsed.from,
      to: parsed.to,
      timeZone: parsed.timeZone,
      groupBy: "project",
      ...(parsed.projectId === undefined ? {} : { projectId: parsed.projectId }),
    });
    const byProject = new Map(groups.map((group) => [group.key, group]));

    return rows.map((row) => {
      const group = byProject.get(row.projectId);
      const seconds = group?.seconds ?? 0n;
      const amounts = group?.amounts ?? [];
      const thresholds = row.thresholds.map((value) => decimal(value));
      const kind: BudgetKind = row.kind === "hours" ? "hours" : "amount";
      if (kind === "hours") {
        const budgetSeconds = row.seconds ?? 0n;
        const status = budgetStatus({
          budget: { kind: "hours", seconds: budgetSeconds },
          consumed: seconds,
          thresholds,
        });
        return {
          budgetId: row.id,
          projectId: row.projectId,
          kind,
          thresholds,
          budgetSeconds,
          budgetAmount: null,
          consumedSeconds: seconds,
          consumedAmount: null,
          otherAmounts: [],
          remainingSeconds: status.remaining,
          remainingAmount: null,
          ratio: status.ratio,
          crossed: status.crossed,
          status,
        };
      }
      const currency = assertCurrencyCode(row.amountCurrency ?? "");
      const budgetAmount = money(row.amountMinor ?? 0n, currency);
      const consumedAmount =
        amounts.find((item) => item.currency === currency) ?? money(0n, currency);
      const otherAmounts = amounts.filter((item) => item.currency !== currency);
      const status = budgetStatus({
        budget: { kind: "amount", amount: budgetAmount },
        consumed: consumedAmount,
        thresholds,
      });
      return {
        budgetId: row.id,
        projectId: row.projectId,
        kind,
        thresholds,
        budgetSeconds: null,
        budgetAmount,
        consumedSeconds: seconds,
        consumedAmount: status.consumed,
        otherAmounts,
        remainingSeconds: null,
        remainingAmount: status.remaining,
        ratio: status.ratio,
        crossed: status.crossed,
        status,
      };
    });
  }
}
