import { createHash } from "node:crypto";
import {
  billingRateUnit,
  buildInvoiceDraft,
  type BillableEntry,
  type BillingMode,
  type DraftAdjustment,
  type DurationRounding,
  type InvoiceDraft,
  type InvoiceDraftOptions,
  type ProjectBilling,
  type ResolvedRate,
} from "@fairhour/core";
import {
  ClientsRepository,
  ExpensesRepository,
  InvoicesRepository,
  ProjectsRepository,
  RatesRepository,
  TaxProfilesRepository,
  TimeEntriesRepository,
  type Client,
  type Id,
  type Invoice,
  type InvoiceDraftLineInput,
  type JsonObject,
  type Project,
  type TaxProfile,
  type WorkspaceScope,
} from "@fairhour/db";
import { assertCurrencyCode, decimalToString, priceToJson } from "@fairhour/money";
import { currencyCodeSchema, decimalSchema } from "@fairhour/money/zod";
import {
  computationFromJson,
  computationToJson,
  countryCode,
  formatComputation,
  invoiceInputToJson,
  isJsonValue,
  isoDate,
  yearOf,
  type ClientInput,
  type ExchangeRecord,
  type FormattedComputation,
  type FormattedTraceStep,
  type InvoiceComputation,
  type InvoiceInput,
  type JsonValue,
  type LineTaxTreatment,
  type LocaleTag,
  type PackFacts,
  type PackHandle,
  type TaxPack,
} from "@fairhour/tax-core";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { permittedProcedure } from "../permissions";
import { taxPackRegistry } from "../tax-packs";
import { router } from "../trpc";
import { auditDtoFields, idInput, moneyDtoSchema, toMoneyDto, workspaceScope } from "./shared";

const roundingModeSchema = z.enum([
  "halfUp",
  "halfEven",
  "halfDown",
  "up",
  "down",
  "ceiling",
  "floor",
]);

const jsonObjectSchema = z.custom<JsonObject>(
  (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value) && isJsonValue(value),
  { error: "Expected a JSON object" },
);

const packOptionsSchema = z.custom<Readonly<Record<string, JsonValue>>>(
  (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value) && isJsonValue(value),
  { error: "Expected a JSON object" },
);

const exchangeRateInput = z
  .object({
    from: currencyCodeSchema,
    rate: decimalSchema,
    date: z.iso.date(),
    source: z.string().max(200).optional(),
  })
  .strict();

const invoiceRequestShape = {
  clientId: z.uuid(),
  taxProfileId: z.uuid().nullable().optional(),
  documentKind: z.enum(["invoice", "credit-note"]).optional(),
  issueDate: z.iso.date(),
  period: z.object({ from: z.iso.date(), to: z.iso.date() }).strict(),
  timeZone: z.string().min(1),
  grouping: z.enum(["project", "task", "entry", "single"]).default("project"),
  hoursScale: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(2),
  hoursRounding: roundingModeSchema.optional(),
  exchangeRates: z.array(exchangeRateInput).optional(),
  expenseIds: z.array(z.uuid()).optional(),
  packOptions: packOptionsSchema.optional(),
};

function checkPeriod(
  value: { readonly period: { readonly from: string; readonly to: string } },
  ctx: z.RefinementCtx,
): void {
  if (value.period.to < value.period.from) {
    ctx.addIssue({
      code: "custom",
      path: ["period", "to"],
      message: "The period end must not precede its start",
    });
  }
}

/** Input of `invoices.preview`: the client, period and draft options to compute a preview. */
export const invoicePreviewInput = z.object(invoiceRequestShape).strict().superRefine(checkPeriod);

/** Input of `invoices.save`: a preview request plus the saved invoice's editable fields. */
export const invoiceSaveInput = z
  .object({
    ...invoiceRequestShape,
    notes: z.string().max(1000).nullable().optional(),
    paymentTermsDays: z.number().int().min(0).nullable().optional(),
  })
  .strict()
  .superRefine(checkPeriod);

const moneyJsonLikeSchema = z.object({ amount: z.string(), currency: currencyCodeSchema }).strict();

/** One adjustment made by the draft builder, with `bigint` seconds encoded as strings. */
export const invoiceAdjustmentOutput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("duration-rounded"),
    entryId: z.string(),
    fromSeconds: z.string(),
    toSeconds: z.string(),
  }),
  z.object({
    kind: z.literal("line-duration-rounded"),
    lineId: z.string(),
    fromSeconds: z.string(),
    toSeconds: z.string(),
  }),
  z.object({
    kind: z.literal("quantity-rounded"),
    lineId: z.string(),
    exact: z.string(),
    rounded: z.string(),
  }),
  z.object({
    kind: z.literal("price-converted"),
    lineId: z.string(),
    from: moneyJsonLikeSchema,
    to: moneyJsonLikeSchema,
  }),
]);

/** Output of `invoices.preview`: the draft lines, adjustments and computed result. */
export const invoicePreviewOutput = z.object({
  clientId: z.uuid(),
  taxProfileId: z.uuid(),
  packId: z.string(),
  packVersion: z.string(),
  issueDate: z.iso.date(),
  currency: currencyCodeSchema,
  draft: z.object({
    input: z.record(z.string(), z.unknown()),
    provenance: z.array(z.object({ lineId: z.string(), entryIds: z.array(z.string()) })),
    adjustments: z.array(invoiceAdjustmentOutput),
  }),
  computation: z.record(z.string(), z.unknown()),
  formatted: z.record(z.string(), z.unknown()),
});

/** An invoice as the API returns it: money is encoded as exact strings and the snapshot decoded. */
export const invoiceOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  clientId: z.uuid(),
  taxProfileId: z.uuid().nullable(),
  status: z.enum(["draft", "issued", "void"]),
  documentKind: z.enum(["invoice", "credit-note"]),
  issueDate: z.iso.date(),
  periodFrom: z.iso.date().nullable(),
  periodTo: z.iso.date().nullable(),
  currency: currencyCodeSchema,
  number: z.string().nullable(),
  numberYear: z.number().int().nullable(),
  numberSequence: z.number().int().nullable(),
  issuedAt: z.iso.datetime().nullable(),
  voidedAt: z.iso.datetime().nullable(),
  voidReason: z.string().nullable(),
  clientSnapshot: z.record(z.string(), z.unknown()),
  notes: z.string().nullable(),
  paymentTermsDays: z.number().int().nullable(),
  dueDate: z.iso.date().nullable(),
  subtotal: moneyDtoSchema.nullable(),
  taxTotal: moneyDtoSchema.nullable(),
  withholdingTotal: moneyDtoSchema.nullable(),
  total: moneyDtoSchema.nullable(),
  netPayable: moneyDtoSchema.nullable(),
  computation: z.record(z.string(), z.unknown()),
  formatted: z.record(z.string(), z.unknown()),
  packId: z.string().nullable(),
  packVersion: z.string().nullable(),
  parametersId: z.string().nullable(),
  parametersEffectiveFrom: z.iso.date().nullable(),
  computedAt: z.iso.datetime().nullable(),
  issuedBy: z.string().nullable(),
  voidedBy: z.string().nullable(),
  ...auditDtoFields,
});

type InvoiceRequest = z.infer<typeof invoicePreviewInput>;

interface PreparedInvoice {
  readonly client: Client;
  readonly profile: TaxProfile;
  readonly handle: PackHandle;
  readonly draft: InvoiceDraft;
  readonly computation: InvoiceComputation;
  readonly formatted: Readonly<Record<LocaleTag, FormattedComputation>>;
  readonly formattedJson: JsonObject;
  readonly entriesById: ReadonlyMap<string, BillableEntry>;
  readonly expenseIds: ReadonlySet<string>;
}

function draftPeriod(input: InvoiceRequest): { readonly from: string; readonly to: string } {
  return { from: input.period.from, to: input.period.to };
}

function toClientInput(client: Client): ClientInput {
  const vatId = client.vatId?.trim();
  return {
    country: countryCode(client.country),
    kind: client.kind,
    isWithholdingAgent: client.isWithholdingAgent,
    ...(vatId === undefined || vatId === "" ? {} : { vatId }),
  };
}

function clientSnapshot(client: Client): JsonObject {
  return {
    id: client.id,
    name: client.name,
    legalName: client.legalName,
    kind: client.kind,
    country: client.country,
    vatId: client.vatId,
    taxCode: client.taxCode,
    email: client.email,
    phone: client.phone,
    addressLine1: client.addressLine1,
    addressLine2: client.addressLine2,
    postalCode: client.postalCode,
    city: client.city,
    province: client.province,
    pec: client.pec,
    sdiCode: client.sdiCode,
    isWithholdingAgent: client.isWithholdingAgent,
    currency: client.currency,
  };
}

function roundMinutes(value: number | null, projectId: Id): 6 | 15 | 30 {
  if (value === 6 || value === 15 || value === 30) return value;
  throw new Error(`Project ${projectId} has an invalid rounding step`);
}

function toRounding(project: Project): DurationRounding {
  if (project.roundingKind === "none") return { kind: "none" };
  if (project.roundingDirection === null) {
    throw new Error(`Project ${project.id} has no rounding direction`);
  }
  return {
    kind: "step",
    minutes: roundMinutes(project.roundingMinutes, project.id),
    direction: project.roundingDirection,
  };
}

function toBillingMode(project: Project): BillingMode {
  switch (project.billingMode) {
    case "hourly":
      return { kind: "hourly" };
    case "fixed":
      if (project.fixedAmount === null) {
        throw new Error(`Fixed-price project ${project.id} has no amount`);
      }
      return { kind: "fixed", amount: project.fixedAmount };
    case "day-rate":
      if (project.hoursPerDay === null || project.halfDayMaxHours === null) {
        throw new Error(`Day-rate project ${project.id} has no day length`);
      }
      return {
        kind: "day-rate",
        hoursPerDay: project.hoursPerDay,
        halfDayMaxHours: project.halfDayMaxHours,
      };
  }
}

function toProjectBilling(project: Project): ProjectBilling {
  return {
    id: project.id,
    name: project.name,
    mode: toBillingMode(project),
    rounding: toRounding(project),
    roundingScope: project.roundingScope,
  };
}

async function listClientProjects(
  scope: WorkspaceScope,
  clientId: Id,
): Promise<readonly Project[]> {
  const repository = scope.repository(ProjectsRepository);
  const projects: Project[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await repository.list(
      cursor === undefined ? { clientId, limit: 200 } : { clientId, limit: 200, cursor },
    );
    projects.push(...page.items);
    if (page.nextCursor === null) return projects;
    cursor = page.nextCursor;
  }
}

async function resolveEntryRates(
  scope: WorkspaceScope,
  clientId: Id,
  entries: readonly BillableEntry[],
  projectsById: ReadonlyMap<string, Project>,
): Promise<readonly BillableEntry[]> {
  const repository = scope.repository(RatesRepository);
  const cache = new Map<string, Promise<ResolvedRate>>();

  function resolve(entry: BillableEntry, unit: "hour" | "day"): Promise<ResolvedRate> {
    const key = `${entry.projectId}|${entry.taskId ?? ""}|${unit}`;
    const existing = cache.get(key);
    if (existing !== undefined) return existing;
    const pending = repository.resolve({
      clientId,
      projectId: entry.projectId,
      ...(entry.taskId === undefined ? {} : { taskId: entry.taskId }),
      unit,
    });
    cache.set(key, pending);
    return pending;
  }

  return Promise.all(
    entries.map(async (entry) => {
      const project = projectsById.get(entry.projectId);
      if (project === undefined) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Project ${entry.projectId} was not found in this workspace`,
        });
      }
      const mode = toBillingMode(project);
      if (mode.kind === "fixed") return entry;
      const unit = billingRateUnit(mode);
      if (unit === undefined) return entry;
      const resolved = await resolve(entry, unit);
      return { ...entry, rate: resolved.rate };
    }),
  );
}

function packForFormatting(handle: PackHandle): TaxPack<never, never, PackFacts, never> {
  // formatComputation only reads the pack metadata and message catalogs; the registry keeps
  // the pack type-erased, so expose just those two fields behind the TaxPack interface.
  return {
    meta: handle.meta,
    messages: handle.messages,
  } as unknown as TaxPack<never, never, PackFacts, never>;
}

type InvoiceFormatted = FormattedComputation & {
  readonly trace: readonly FormattedTraceStep[];
};

function formatInvoice(
  handle: PackHandle,
  computation: InvoiceComputation,
  traceFor: (computation: InvoiceComputation, locale: LocaleTag) => readonly FormattedTraceStep[],
): {
  readonly formatted: Readonly<Record<LocaleTag, InvoiceFormatted>>;
  readonly json: JsonObject;
} {
  const pack = packForFormatting(handle);
  const formatted: Record<LocaleTag, InvoiceFormatted> = {};
  for (const locale of handle.meta.locales) {
    formatted[locale] = {
      ...formatComputation(computation, pack, locale),
      trace: traceFor(computation, locale),
    };
  }
  return { formatted, json: jsonObjectSchema.parse(formatted) };
}

function computationHash(computation: InvoiceComputation): string {
  return createHash("sha256")
    .update(JSON.stringify(computationToJson(computation)), "utf8")
    .digest("hex");
}

async function prepareInvoice(
  scope: WorkspaceScope,
  input: InvoiceRequest,
): Promise<PreparedInvoice> {
  const client = await scope.repository(ClientsRepository).get(input.clientId);
  if (client === null) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Client ${input.clientId} was not found in this workspace`,
    });
  }

  const profiles = scope.repository(TaxProfilesRepository);
  const profile =
    input.taxProfileId === undefined || input.taxProfileId === null
      ? await profiles.getDefault()
      : await profiles.get(input.taxProfileId);
  if (profile === null) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message:
        input.taxProfileId === undefined || input.taxProfileId === null
          ? "No default tax profile was found in this workspace"
          : `Tax profile ${input.taxProfileId} was not found in this workspace`,
    });
  }

  const registered = taxPackRegistry.get(profile.packId);
  if (registered === undefined) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Unknown tax pack "${profile.packId}"`,
    });
  }
  const handle = registered.handle;

  const projects = await listClientProjects(scope, client.id);
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const billable = await scope.repository(TimeEntriesRepository).listBillable({
    clientId: client.id,
    periodFrom: input.period.from,
    periodTo: input.period.to,
    timeZone: input.timeZone,
  });
  const entries = await resolveEntryRates(scope, client.id, billable, projectsById);
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]));

  const expenseIds = input.expenseIds ?? [];
  const extraLines = await scope.repository(ExpensesRepository).toExtraLines(expenseIds);
  const exchangeRates: readonly ExchangeRecord[] | undefined = input.exchangeRates?.map((rate) => ({
    from: rate.from,
    rate: rate.rate,
    date: isoDate(rate.date),
    ...(rate.source === undefined ? {} : { source: rate.source }),
  }));
  const options: InvoiceDraftOptions = {
    issueDate: isoDate(input.issueDate),
    period: { from: isoDate(input.period.from), to: isoDate(input.period.to) },
    timeZone: input.timeZone,
    grouping: input.grouping,
    hoursScale: input.hoursScale,
    ...(input.hoursRounding === undefined ? {} : { hoursRounding: input.hoursRounding }),
    currency: assertCurrencyCode(client.currency),
    ...(exchangeRates === undefined ? {} : { exchangeRates }),
    client: toClientInput(client),
    ...(extraLines.length === 0 ? {} : { extraLines }),
    ...(input.packOptions === undefined ? {} : { packOptions: input.packOptions }),
  };

  const built = buildInvoiceDraft(entries, projects.map(toProjectBilling), options);
  const documentKind = input.documentKind ?? built.input.documentKind;
  const invoiceInput: InvoiceInput =
    documentKind === built.input.documentKind ? built.input : { ...built.input, documentKind };
  const draft: InvoiceDraft = { ...built, input: invoiceInput };
  const computation = handle.compute(profile.config, invoiceInput);
  const formatted = formatInvoice(handle, computation, registered.trace);

  return {
    client,
    profile,
    handle,
    draft,
    computation,
    formatted: formatted.formatted,
    formattedJson: formatted.json,
    entriesById,
    expenseIds: new Set(expenseIds),
  };
}

function toAdjustmentDto(adjustment: DraftAdjustment): z.infer<typeof invoiceAdjustmentOutput> {
  switch (adjustment.kind) {
    case "duration-rounded":
      return {
        kind: adjustment.kind,
        entryId: adjustment.entryId,
        fromSeconds: adjustment.fromSeconds.toString(),
        toSeconds: adjustment.toSeconds.toString(),
      };
    case "line-duration-rounded":
      return {
        kind: adjustment.kind,
        lineId: adjustment.lineId,
        fromSeconds: adjustment.fromSeconds.toString(),
        toSeconds: adjustment.toSeconds.toString(),
      };
    case "quantity-rounded":
      return {
        kind: adjustment.kind,
        lineId: adjustment.lineId,
        exact: adjustment.exact,
        rounded: decimalToString(adjustment.rounded),
      };
    case "price-converted":
      return {
        kind: adjustment.kind,
        lineId: adjustment.lineId,
        from: {
          amount: priceToJson(adjustment.from).amount,
          currency: assertCurrencyCode(adjustment.from.currency),
        },
        to: {
          amount: priceToJson(adjustment.to).amount,
          currency: assertCurrencyCode(adjustment.to.currency),
        },
      };
  }
}

function toDraftTreatment(treatment: LineTaxTreatment): InvoiceDraftLineInput["treatment"] {
  switch (treatment.kind) {
    case "standard":
    case "excluded":
      return { kind: treatment.kind };
    case "rate":
      return { kind: "rate", rate: treatment.rate };
    case "exempt":
    case "out-of-scope":
      return {
        kind: treatment.kind,
        ...(treatment.reference === undefined ? {} : { reference: treatment.reference }),
      };
  }
}

function baseLineId(lineId: string): string {
  return lineId.replace(/:\d+$/, "");
}

function toDraftLines(
  draft: InvoiceDraft,
  entriesById: ReadonlyMap<string, BillableEntry>,
  expenseIds: ReadonlySet<string>,
): InvoiceDraftLineInput[] {
  return draft.input.lines.map((line, index) => {
    const entryIds = draft.provenance[index]?.entryIds ?? [];
    const firstEntry = entryIds
      .map((entryId) => entriesById.get(entryId))
      .find((entry) => entry !== undefined);
    let projectId: Id | null = firstEntry?.projectId ?? null;
    let taskId: Id | null = firstEntry?.taskId ?? null;
    let expenseId: Id | null = null;

    if (line.id.startsWith("x:")) {
      const candidate = line.id.slice(2);
      if (expenseIds.has(candidate)) expenseId = candidate;
    } else if (line.id.startsWith("p:")) {
      projectId ??= baseLineId(line.id.slice(2));
    } else if (line.id.startsWith("t:")) {
      taskId ??= baseLineId(line.id.slice(2));
    }

    return {
      kind: line.kind,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice,
      treatment: toDraftTreatment(line.treatment),
      ...(projectId === null ? {} : { projectId }),
      ...(taskId === null ? {} : { taskId }),
      ...(expenseId === null ? {} : { expenseId }),
      entryIds,
    };
  });
}

function toInvoiceDto(
  row: Invoice,
  computation: Readonly<Record<string, unknown>>,
  formatted: Readonly<Record<string, unknown>>,
): z.infer<typeof invoiceOutput> {
  return invoiceOutput.parse({
    ...row,
    currency: assertCurrencyCode(row.currency),
    subtotal: toMoneyDto(row.subtotal),
    taxTotal: toMoneyDto(row.taxTotal),
    withholdingTotal: toMoneyDto(row.withholdingTotal),
    total: toMoneyDto(row.total),
    netPayable: toMoneyDto(row.netPayable),
    computation,
    formatted,
  });
}

function notFound(id: string): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `Invoice ${id} was not found in this workspace`,
  });
}

/** Invoice previews computed with the workspace's tax pack and immutable issued snapshots. */
export const invoicesRouter = router({
  preview: permittedProcedure("workspace:read")
    .input(invoicePreviewInput)
    .output(invoicePreviewOutput)
    .query(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const prepared = await prepareInvoice(scope, input);
      return invoicePreviewOutput.parse({
        clientId: prepared.client.id,
        taxProfileId: prepared.profile.id,
        packId: prepared.handle.meta.id,
        packVersion: prepared.handle.meta.version,
        issueDate: input.issueDate,
        currency: assertCurrencyCode(prepared.client.currency),
        draft: {
          input: invoiceInputToJson(prepared.draft.input),
          provenance: prepared.draft.provenance.map((line) => ({
            lineId: line.lineId,
            entryIds: [...line.entryIds],
          })),
          adjustments: prepared.draft.adjustments.map(toAdjustmentDto),
        },
        computation: computationToJson(prepared.computation),
        formatted: prepared.formattedJson,
      });
    }),

  save: permittedProcedure("billing:manage")
    .input(invoiceSaveInput)
    .output(invoiceOutput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const prepared = await prepareInvoice(scope, input);
      const computation = computationToJson(prepared.computation);
      const snapshot = {
        computation,
        formatted: prepared.formattedJson,
        hash: computationHash(prepared.computation),
        computedAt: new Date().toISOString(),
        packId: prepared.computation.pack.id,
        packVersion: prepared.computation.pack.version,
        parametersId: prepared.computation.parameters.id,
        parametersEffectiveFrom: prepared.computation.parameters.effectiveFrom,
      };
      const lines = toDraftLines(prepared.draft, prepared.entriesById, prepared.expenseIds);
      const issueDate = isoDate(input.issueDate);

      const issued = await scope.transaction(async (tx) => {
        const invoices = tx.repository(InvoicesRepository);
        const draft = await invoices.createDraft({
          clientId: prepared.client.id,
          taxProfileId: prepared.profile.id,
          documentKind: prepared.draft.input.documentKind,
          issueDate,
          periodFrom: draftPeriod(input).from,
          periodTo: draftPeriod(input).to,
          currency: prepared.client.currency,
          notes: input.notes ?? null,
          paymentTermsDays: input.paymentTermsDays ?? prepared.client.paymentTermsDays,
          clientSnapshot: clientSnapshot(prepared.client),
          lines,
        });
        return invoices.issue(draft.id, {
          issueDate,
          numberYear: yearOf(issueDate),
          snapshot,
        });
      });

      const stored = computationFromJson(issued.computationJson ?? snapshot.computation);
      return toInvoiceDto(issued, computationToJson(stored), prepared.formattedJson);
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(invoiceOutput)
    .query(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const invoice = await scope.repository(InvoicesRepository).get(input.id);
      if (invoice === null) throw notFound(input.id);
      if (invoice.computationJson === null) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Invoice ${input.id} has no computation snapshot`,
        });
      }
      const decoded = computationFromJson(invoice.computationJson);
      return toInvoiceDto(
        invoice,
        computationToJson(decoded),
        invoice.computationFormattedJson ?? {},
      );
    }),
});
