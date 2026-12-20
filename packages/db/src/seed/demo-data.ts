import type { CurrencyCode } from "@fairhour/money";
import type { users } from "../schema/auth.ts";
import type { budgets } from "../schema/budgets.ts";
import type { clients } from "../schema/clients.ts";
import type { expenses } from "../schema/expenses.ts";
import type { invoiceLines, invoices } from "../schema/invoices.ts";
import type { projects } from "../schema/projects.ts";
import type { rates } from "../schema/rates.ts";
import type { tags } from "../schema/tags.ts";
import type { tasks } from "../schema/tasks.ts";
import type { taxProfiles } from "../schema/tax-profiles.ts";
import type { timeEntries, timeEntryTags } from "../schema/time-entries.ts";
import type { memberships, workspaces } from "../schema/workspaces.ts";
import { seedUuid } from "./ids.ts";
import { createSeededRandom } from "./rng.ts";

/** The seed string of the demo data: changing it changes every generated entry time and length. */
export const DEMO_SEED = "fairhour-demo-seed-v1";

const SEEDED_AT = new Date("2025-12-15T10:00:00.000Z");
const ENTRIES_FROM = new Date(Date.UTC(2026, 0, 5));
const ENTRIES_TO = new Date(Date.UTC(2026, 5, 30));

export interface DemoSeedData {
  readonly users: readonly (typeof users.$inferInsert)[];
  readonly workspaces: readonly (typeof workspaces.$inferInsert)[];
  readonly memberships: readonly (typeof memberships.$inferInsert)[];
  readonly taxProfiles: readonly (typeof taxProfiles.$inferInsert)[];
  readonly tags: readonly (typeof tags.$inferInsert)[];
  readonly clients: readonly (typeof clients.$inferInsert)[];
  readonly projects: readonly (typeof projects.$inferInsert)[];
  readonly tasks: readonly (typeof tasks.$inferInsert)[];
  readonly rates: readonly (typeof rates.$inferInsert)[];
  readonly budgets: readonly (typeof budgets.$inferInsert)[];
  readonly expenses: readonly (typeof expenses.$inferInsert)[];
  readonly timeEntries: readonly (typeof timeEntries.$inferInsert)[];
  readonly timeEntryTags: readonly (typeof timeEntryTags.$inferInsert)[];
  readonly invoices: readonly (typeof invoices.$inferInsert)[];
  readonly invoiceLines: readonly (typeof invoiceLines.$inferInsert)[];
}

interface FixedAmount {
  readonly minor: bigint;
  readonly currency: CurrencyCode;
}

interface ClientBlueprint {
  readonly key: string;
  readonly name: string;
  readonly legalName: string | null;
  readonly kind: "business" | "individual" | "public-administration";
  readonly country: string;
  readonly vatId: string | null;
  readonly taxCode: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly addressLine1: string | null;
  readonly addressLine2: string | null;
  readonly postalCode: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly pec: string | null;
  readonly sdiCode: string | null;
  readonly isWithholdingAgent: boolean;
  readonly currency: CurrencyCode;
  readonly billingMode: "hourly" | "fixed" | "day-rate";
  readonly fixedAmount: FixedAmount | null;
  readonly hoursPerDay: string | null;
  readonly halfDayMaxHours: string | null;
  readonly roundingKind: "none" | "step";
  readonly roundingMinutes: 6 | 15 | 30 | null;
  readonly roundingDirection: "up" | "nearest" | "down" | null;
  readonly roundingScope: "entry" | "line";
  readonly paymentTermsDays: number;
  readonly notes: string | null;
}

type ClientInput = Pick<ClientBlueprint, "key" | "name" | "country" | "currency"> &
  Partial<Omit<ClientBlueprint, "key" | "name" | "country" | "currency">>;

function client(input: ClientInput): ClientBlueprint {
  return {
    key: input.key,
    name: input.name,
    country: input.country,
    currency: input.currency,
    legalName: input.legalName ?? null,
    kind: input.kind ?? "business",
    vatId: input.vatId ?? null,
    taxCode: input.taxCode ?? null,
    email: input.email ?? null,
    phone: input.phone ?? null,
    addressLine1: input.addressLine1 ?? null,
    addressLine2: input.addressLine2 ?? null,
    postalCode: input.postalCode ?? null,
    city: input.city ?? null,
    province: input.province ?? null,
    pec: input.pec ?? null,
    sdiCode: input.sdiCode ?? null,
    isWithholdingAgent: input.isWithholdingAgent ?? false,
    billingMode: input.billingMode ?? "hourly",
    fixedAmount: input.fixedAmount ?? null,
    hoursPerDay: input.hoursPerDay ?? null,
    halfDayMaxHours: input.halfDayMaxHours ?? null,
    roundingKind: input.roundingKind ?? "none",
    roundingMinutes: input.roundingMinutes ?? null,
    roundingDirection: input.roundingDirection ?? null,
    roundingScope: input.roundingScope ?? "entry",
    paymentTermsDays: input.paymentTermsDays ?? 30,
    notes: input.notes ?? null,
  };
}

interface TaskBlueprint {
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly estimateHours: number;
  readonly isBillable: boolean;
}

type BudgetBlueprint =
  | { readonly kind: "hours"; readonly targetPercent: number }
  | { readonly kind: "amount"; readonly targetPercent: number; readonly rate: string };

interface ProjectBlueprint {
  readonly key: string;
  readonly clientKey: string;
  readonly name: string;
  readonly code: string | null;
  readonly description: string | null;
  readonly currency: CurrencyCode;
  readonly billingMode: "hourly" | "fixed" | "day-rate";
  readonly fixedAmount: FixedAmount | null;
  readonly hoursPerDay: string | null;
  readonly halfDayMaxHours: string | null;
  readonly roundingKind: "none" | "step";
  readonly roundingMinutes: 6 | 15 | 30 | null;
  readonly roundingDirection: "up" | "nearest" | "down" | null;
  readonly roundingScope: "entry" | "line";
  readonly isBillable: boolean;
  readonly color: string | null;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly tasks: readonly TaskBlueprint[];
  readonly descriptions: readonly string[];
  readonly budget: BudgetBlueprint | null;
}

type ProjectInput = Pick<
  ProjectBlueprint,
  "key" | "clientKey" | "name" | "currency" | "tasks" | "descriptions"
> &
  Partial<
    Omit<ProjectBlueprint, "key" | "clientKey" | "name" | "currency" | "tasks" | "descriptions">
  >;

function project(input: ProjectInput): ProjectBlueprint {
  return {
    key: input.key,
    clientKey: input.clientKey,
    name: input.name,
    currency: input.currency,
    tasks: input.tasks,
    descriptions: input.descriptions,
    code: input.code ?? null,
    description: input.description ?? null,
    billingMode: input.billingMode ?? "hourly",
    fixedAmount: input.fixedAmount ?? null,
    hoursPerDay: input.hoursPerDay ?? null,
    halfDayMaxHours: input.halfDayMaxHours ?? null,
    roundingKind: input.roundingKind ?? "none",
    roundingMinutes: input.roundingMinutes ?? null,
    roundingDirection: input.roundingDirection ?? null,
    roundingScope: input.roundingScope ?? "entry",
    isBillable: input.isBillable ?? true,
    color: input.color ?? null,
    startsOn: input.startsOn ?? null,
    endsOn: input.endsOn ?? null,
    budget: input.budget ?? null,
  };
}

function task(
  key: string,
  name: string,
  description: string,
  estimateHours: number,
): TaskBlueprint {
  return { key, name, description, estimateHours, isBillable: true };
}

interface RateBlueprint {
  readonly key: string;
  readonly scope: "workspace" | "client" | "project" | "task";
  readonly targetKey: string | null;
  readonly unit: "hour" | "day";
  readonly amount: string;
  readonly currency: CurrencyCode;
}

interface TagBlueprint {
  readonly key: string;
  readonly name: string;
  readonly color: string;
}

interface ExpenseBlueprint {
  readonly key: string;
  readonly clientKey: string | null;
  readonly projectKey: string | null;
  readonly kind: "expense" | "reimbursement" | "goods" | "mileage";
  readonly spentOn: string;
  readonly description: string;
  readonly quantity: string;
  readonly unit: "item" | "km";
  readonly unitPrice: string;
  readonly currency: CurrencyCode;
  readonly billable: boolean;
  readonly notes: string | null;
}

interface DraftInvoiceBlueprint {
  readonly key: string;
  readonly projectKey: string;
  readonly issueDate: string;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly notes: string;
  readonly lineDescription: string;
}

interface TaxProfileBlueprint {
  readonly key: string;
  readonly name: string;
  readonly packId: string;
  readonly country: string;
  readonly config: Record<string, unknown>;
}

interface WorkspaceBlueprint {
  readonly slug: string;
  readonly name: string;
  readonly defaultCurrency: CurrencyCode;
  readonly defaultTimeZone: string;
  readonly defaultLocale: "en" | "it";
  readonly user: {
    readonly name: string;
    readonly email: string;
    readonly timeZone: string;
  };
  readonly taxProfiles: readonly TaxProfileBlueprint[];
  readonly tags: readonly TagBlueprint[];
  readonly clients: readonly ClientBlueprint[];
  readonly projects: readonly ProjectBlueprint[];
  readonly rates: readonly RateBlueprint[];
  readonly expenses: readonly ExpenseBlueprint[];
  readonly draftInvoice: DraftInvoiceBlueprint;
}

function rate(
  key: string,
  scope: RateBlueprint["scope"],
  targetKey: string | null,
  unit: RateBlueprint["unit"],
  amount: string,
  currency: CurrencyCode,
): RateBlueprint {
  return { key, scope, targetKey, unit, amount, currency };
}

const WORKSPACES: readonly WorkspaceBlueprint[] = [
  {
    slug: "demo-giulia-bianchi-design",
    name: "Giulia Bianchi Design",
    defaultCurrency: "EUR",
    defaultTimeZone: "Europe/Rome",
    defaultLocale: "it",
    user: {
      name: "Giulia Bianchi",
      email: "giulia.bianchi@demo.fairhour.dev",
      timeZone: "Europe/Rome",
    },
    taxProfiles: [
      {
        key: "forfettario",
        name: "Forfettario INPS",
        packId: "it",
        country: "IT",
        config: {
          regime: "forfettario",
          socialSecurity: {
            kind: "inps-gestione-separata",
            rivalsa: true,
            rate: "4",
          },
          stampDuty: { charge: "client" },
          revenueTracker: { warningRatio: "80" },
        },
      },
    ],
    tags: [
      { key: "branding", name: "Branding", color: "#D97706" },
      { key: "editorial", name: "Editorial", color: "#2563EB" },
      { key: "ui", name: "UI design", color: "#059669" },
      { key: "admin", name: "Amministrazione", color: "#6B7280" },
    ],
    clients: [
      client({
        key: "lumen",
        name: "Atelier Lumen",
        legalName: "Atelier Lumen S.r.l.",
        country: "IT",
        vatId: "IT01234567890",
        email: "amministrazione@atelierlumen.example",
        addressLine1: "Via della Scala 18",
        postalCode: "50123",
        city: "Firenze",
        province: "FI",
        pec: "atelierlumen@pec.example",
        sdiCode: "ABC1234",
        currency: "EUR",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
        notes: "Brand identity and art direction",
      }),
      client({
        key: "aurora",
        name: "Casa Editrice Aurora",
        legalName: "Casa Editrice Aurora S.p.A.",
        country: "IT",
        vatId: "IT09876543210",
        email: "redazione@aurora.example",
        addressLine1: "Via Torino 45",
        postalCode: "20123",
        city: "Milano",
        province: "MI",
        pec: "aurora@pec.example",
        sdiCode: "XYZ9876",
        currency: "EUR",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "up",
        roundingScope: "line",
        paymentTermsDays: 45,
        notes: "Editorial design and monthly layout",
      }),
      client({
        key: "zurich",
        name: "Kreativwerk Zürich GmbH",
        legalName: "Kreativwerk Zürich GmbH",
        country: "CH",
        vatId: "CHE-123.456.789",
        email: "buchhaltung@kreativwerk.example",
        addressLine1: "Bahnhofstrasse 24",
        postalCode: "8001",
        city: "Zürich",
        currency: "CHF",
        notes: "Packaging and web design",
      }),
    ],
    projects: [
      project({
        key: "brand-identity",
        clientKey: "lumen",
        name: "Brand identity",
        code: "LUM-2026",
        description: "Complete visual identity and brand guidelines",
        currency: "EUR",
        billingMode: "fixed",
        fixedAmount: { minor: 650_000n, currency: "EUR" },
        color: "#D97706",
        startsOn: "2026-01-05",
        endsOn: "2026-04-30",
        tasks: [
          task("concept", "Concetto creativo", "Moodboard e concetto di marca", 16),
          task("logo", "Logo e simbolo", "Studio del logo e varianti", 32),
          task("guidelines", "Linee guida", "Manuale d'identità visiva", 20),
        ],
        descriptions: [
          "Brand concept workshop",
          "Logo sketches and refinement",
          "Brand guidelines layout",
          "Client feedback review",
        ],
        budget: { kind: "hours", targetPercent: 82 },
      }),
      project({
        key: "editorial",
        clientKey: "aurora",
        name: "Rivista Aurora — impaginazione",
        code: "AUR-IT",
        description: "Monthly magazine layout and cover art",
        currency: "EUR",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
        color: "#2563EB",
        startsOn: "2026-01-12",
        tasks: [
          task("layout", "Impaginazione", "Impaginazione del numero mensile", 24),
          task("cover", "Copertina", "Concept e illustrazione di copertina", 8),
          task("proofs", "Revisione bozze", "Correzioni con la redazione", 6),
        ],
        descriptions: [
          "Impaginazione numero mensile",
          "Copertina e illustrazioni",
          "Revisione bozze con la redazione",
          "Preparazione file di stampa",
        ],
        budget: { kind: "hours", targetPercent: 78 },
      }),
      project({
        key: "packaging",
        clientKey: "zurich",
        name: "Packaging relaunch",
        code: "KW-PACK",
        description: "Packaging system and product illustrations",
        currency: "CHF",
        color: "#059669",
        startsOn: "2026-02-02",
        tasks: [
          task("packaging-design", "Packaging design", "Sistema di packaging", 22),
          task("illustration", "Illustrazioni", "Illustrazioni di prodotto", 14),
        ],
        descriptions: ["Packaging concept", "Illustrazioni di prodotto", "Revisione stampa"],
        budget: { kind: "hours", targetPercent: 88 },
      }),
    ],
    rates: [
      rate("workspace-hour", "workspace", null, "hour", "55", "EUR"),
      rate("workspace-day", "workspace", null, "day", "420", "EUR"),
      rate("client-lumen-hour", "client", "lumen", "hour", "62", "EUR"),
      rate("client-aurora-hour", "client", "aurora", "hour", "58", "EUR"),
      rate("project-editorial-hour", "project", "editorial", "hour", "60", "EUR"),
      rate("project-packaging-hour", "project", "packaging", "hour", "85", "CHF"),
      rate("project-brand-identity-hour", "project", "brand-identity", "hour", "65", "EUR"),
      rate("task-guidelines-hour", "task", "brand-identity/guidelines", "hour", "70", "EUR"),
    ],
    expenses: [
      {
        key: "stock-photos",
        clientKey: "aurora",
        projectKey: "editorial",
        kind: "expense",
        spentOn: "2026-02-18",
        description: "Stock photography licence",
        quantity: "1",
        unit: "item",
        unitPrice: "89",
        currency: "EUR",
        billable: true,
        notes: null,
      },
      {
        key: "print-proofs",
        clientKey: "aurora",
        projectKey: "editorial",
        kind: "expense",
        spentOn: "2026-03-12",
        description: "Print proofs and paper samples",
        quantity: "1",
        unit: "item",
        unitPrice: "42.5",
        currency: "EUR",
        billable: true,
        notes: null,
      },
      {
        key: "workshop-travel",
        clientKey: "lumen",
        projectKey: "brand-identity",
        kind: "mileage",
        spentOn: "2026-01-22",
        description: "Travel to the client workshop",
        quantity: "64",
        unit: "km",
        unitPrice: "0.4253",
        currency: "EUR",
        billable: true,
        notes: "Round trip Florence",
      },
    ],
    draftInvoice: {
      key: "brand-identity-draft",
      projectKey: "brand-identity",
      issueDate: "2026-05-04",
      periodFrom: "2026-01-05",
      periodTo: "2026-04-30",
      notes: "Brand identity project — final invoice draft",
      lineDescription: "Brand identity — fixed price",
    },
  },
  {
    slug: "demo-marco-rossi-sviluppo",
    name: "Marco Rossi Sviluppo",
    defaultCurrency: "EUR",
    defaultTimeZone: "Europe/Rome",
    defaultLocale: "it",
    user: {
      name: "Marco Rossi",
      email: "marco.rossi@demo.fairhour.dev",
      timeZone: "Europe/Rome",
    },
    taxProfiles: [
      {
        key: "ordinario",
        name: "Ordinario INPS",
        packId: "it",
        country: "IT",
        config: {
          regime: "ordinario",
          socialSecurity: {
            kind: "inps-gestione-separata",
            rivalsa: true,
            rate: "4",
          },
          withholding: {
            enabled: true,
            rate: "20",
            baseShare: "100",
            tipoRitenuta: "RT01",
            causalePagamento: "A",
          },
          stampDuty: { charge: "client" },
          splitPayment: "auto",
        },
      },
    ],
    tags: [
      { key: "backend", name: "Backend", color: "#7C3AED" },
      { key: "frontend", name: "Frontend", color: "#0891B2" },
      { key: "review", name: "Code review", color: "#DC2626" },
      { key: "devops", name: "DevOps", color: "#6B7280" },
    ],
    clients: [
      client({
        key: "banca",
        name: "Banca Alpina S.p.A.",
        legalName: "Banca Alpina S.p.A.",
        country: "IT",
        vatId: "IT01112223334",
        email: "fornitori@bancaalpina.example",
        addressLine1: "Via Mantova 12",
        postalCode: "38122",
        city: "Trento",
        province: "TN",
        pec: "bancaalpina@pec.example",
        sdiCode: "BA12345",
        isWithholdingAgent: true,
        currency: "EUR",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "up",
        paymentTermsDays: 60,
        notes: "Home banking portal",
      }),
      client({
        key: "brightline",
        name: "Brightline Inc.",
        country: "US",
        email: "ap@brightline.example",
        addressLine1: "500 Congress Ave",
        postalCode: "78701",
        province: "TX",
        city: "Austin",
        currency: "USD",
        notes: "Payments integration, US client",
      }),
      client({
        key: "regione",
        name: "Regione Toscana",
        legalName: "Regione Toscana",
        kind: "public-administration",
        country: "IT",
        vatId: "IT00112233445",
        taxCode: "00112233445",
        email: "digital@regione.example",
        addressLine1: "Piazza del Consiglio 4",
        postalCode: "50122",
        city: "Firenze",
        province: "FI",
        pec: "protocollo@pec.regione.example",
        sdiCode: "RT12345",
        currency: "EUR",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
        notes: "Public administration digital dashboard",
      }),
    ],
    projects: [
      project({
        key: "client-portal",
        clientKey: "banca",
        name: "Portale clienti",
        code: "BA-PORTAL",
        description: "Online banking portal refresh",
        currency: "EUR",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "up",
        color: "#7C3AED",
        startsOn: "2026-01-05",
        tasks: [
          task("api", "API conti", "API REST per conti e movimenti", 36),
          task("frontend", "Frontend", "Componenti del portale", 48),
          task("code-review", "Code review", "Revisione e test di integrazione", 10),
        ],
        descriptions: [
          "Implementazione API conti",
          "Componenti frontend del portale",
          "Code review e test di integrazione",
          "Riunione tecnica con il cliente",
        ],
        budget: { kind: "hours", targetPercent: 91 },
      }),
      project({
        key: "payments",
        clientKey: "brightline",
        name: "Payments integration",
        code: "BL-PAY",
        description: "Payment gateway integration and reconciliation",
        currency: "USD",
        color: "#0891B2",
        startsOn: "2026-01-19",
        tasks: [
          task("gateway", "Gateway integration", "Integrazione del gateway di pagamento", 32),
          task("reconciliation", "Reconciliation", "Report di riconciliazione", 18),
          task("testing", "Testing", "Test di integrazione", 12),
        ],
        descriptions: [
          "Payment gateway integration",
          "Reconciliation report",
          "Integration tests",
          "API documentation",
        ],
        budget: { kind: "amount", targetPercent: 84, rate: "120" },
      }),
      project({
        key: "regional-dashboard",
        clientKey: "regione",
        name: "Cruscotto regionale",
        code: "RT-DASH",
        description: "Regional data dashboard, fixed-price delivery",
        currency: "EUR",
        billingMode: "fixed",
        fixedAmount: { minor: 1_800_000n, currency: "EUR" },
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
        color: "#DC2626",
        startsOn: "2026-02-02",
        endsOn: "2026-06-30",
        tasks: [
          task("ingestion", "Ingestione dati", "Pipeline di ingestione dati regionali", 48),
          task("dashboard", "Cruscotto", "Sviluppo del cruscotto", 64),
          task("security", "Revisione sicurezza", "Verifica sicurezza e accessibilità", 16),
        ],
        descriptions: [
          "Ingestione dati regionali",
          "Sviluppo cruscotto",
          "Revisione sicurezza",
          "Collaudo con la Regione",
        ],
        budget: { kind: "hours", targetPercent: 97 },
      }),
    ],
    rates: [
      rate("workspace-hour", "workspace", null, "hour", "75", "EUR"),
      rate("workspace-day", "workspace", null, "day", "600", "EUR"),
      rate("client-banca-hour", "client", "banca", "hour", "80", "EUR"),
      rate("client-brightline-hour", "client", "brightline", "hour", "110", "USD"),
      rate("project-payments-hour", "project", "payments", "hour", "120", "USD"),
      rate("project-regional-hour", "project", "regional-dashboard", "hour", "85", "EUR"),
      rate("task-code-review-hour", "task", "client-portal/code-review", "hour", "90", "EUR"),
    ],
    expenses: [
      {
        key: "cloud-staging",
        clientKey: "banca",
        projectKey: "client-portal",
        kind: "expense",
        spentOn: "2026-02-28",
        description: "Cloud hosting staging",
        quantity: "1",
        unit: "item",
        unitPrice: "145",
        currency: "EUR",
        billable: true,
        notes: null,
      },
      {
        key: "monitoring",
        clientKey: "brightline",
        projectKey: "payments",
        kind: "expense",
        spentOn: "2026-03-10",
        description: "Monitoring SaaS subscription",
        quantity: "1",
        unit: "item",
        unitPrice: "49",
        currency: "USD",
        billable: true,
        notes: null,
      },
      {
        key: "site-visit",
        clientKey: "regione",
        projectKey: "regional-dashboard",
        kind: "mileage",
        spentOn: "2026-03-05",
        description: "Site visit in Florence",
        quantity: "180",
        unit: "km",
        unitPrice: "0.4253",
        currency: "EUR",
        billable: true,
        notes: "Kick-off meeting",
      },
    ],
    draftInvoice: {
      key: "regional-dashboard-draft",
      projectKey: "regional-dashboard",
      issueDate: "2026-07-01",
      periodFrom: "2026-02-02",
      periodTo: "2026-06-30",
      notes: "Fixed-price dashboard delivery — draft invoice",
      lineDescription: "Cruscotto regionale — consegna a corpo",
    },
  },
  {
    slug: "demo-alex-carter-studio",
    name: "Alex Carter Studio",
    defaultCurrency: "GBP",
    defaultTimeZone: "Europe/London",
    defaultLocale: "en",
    user: {
      name: "Alex Carter",
      email: "alex.carter@demo.fairhour.dev",
      timeZone: "Europe/London",
    },
    taxProfiles: [
      {
        key: "uk-vat",
        name: "UK VAT",
        packId: "generic",
        country: "GB",
        config: {
          taxLabel: "VAT",
          tax: { kind: "rate", rate: "20" },
          reverseCharge: { mode: "off" },
          rounding: { mode: "halfUp", taxScope: "per-document" },
        },
      },
    ],
    tags: [
      { key: "strategy", name: "Strategy", color: "#EA580C" },
      { key: "web", name: "Web", color: "#4F46E5" },
      { key: "motion", name: "Motion", color: "#0D9488" },
      { key: "admin", name: "Admin", color: "#6B7280" },
    ],
    clients: [
      client({
        key: "thames",
        name: "Thames Creative Ltd",
        country: "GB",
        vatId: "GB123456789",
        email: "finance@thamescreative.example",
        addressLine1: "12 Argyll Street",
        postalCode: "W1F 7TT",
        city: "London",
        currency: "GBP",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
        notes: "Brand refresh and campaign site",
      }),
      client({
        key: "brooklyn",
        name: "Brooklyn Foundry LLC",
        country: "US",
        email: "billing@brooklynfoundry.example",
        addressLine1: "55 Water Street",
        postalCode: "10041",
        province: "NY",
        city: "New York",
        currency: "USD",
        notes: "Product launch landing page",
      }),
      client({
        key: "maple",
        name: "Maple Maps Inc.",
        country: "CA",
        email: "accounts@maplemaps.example",
        addressLine1: "250 King Street West",
        postalCode: "M5H 1A1",
        province: "ON",
        city: "Toronto",
        currency: "CAD",
        roundingKind: "step",
        roundingMinutes: 30,
        roundingDirection: "up",
        roundingScope: "line",
        paymentTermsDays: 45,
        notes: "Mapping platform retainer",
      }),
    ],
    projects: [
      project({
        key: "brand-refresh",
        clientKey: "thames",
        name: "Brand refresh",
        code: "TC-REFRESH",
        description: "Brand refresh and campaign landing page",
        currency: "GBP",
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
        color: "#EA580C",
        startsOn: "2026-01-05",
        tasks: [
          task("discovery", "Discovery", "Stakeholder interviews and audit", 14),
          task("design-system", "Design system", "Component library and tokens", 40),
          task("campaign", "Campaign assets", "Landing page and social assets", 22),
        ],
        descriptions: [
          "Brand discovery workshop",
          "Design system components",
          "Campaign landing page",
          "Client presentation",
        ],
        budget: { kind: "hours", targetPercent: 81 },
      }),
      project({
        key: "product-launch",
        clientKey: "brooklyn",
        name: "Product launch site",
        code: "BF-LAUNCH",
        description: "Fixed-price product launch landing page",
        currency: "USD",
        billingMode: "fixed",
        fixedAmount: { minor: 950_000n, currency: "USD" },
        color: "#4F46E5",
        startsOn: "2026-02-02",
        endsOn: "2026-05-29",
        tasks: [
          task("wireframes", "Wireframes", "Low and high fidelity wireframes", 18),
          task("build", "Build", "Front-end build", 56),
          task("qa", "QA", "Accessibility and cross-browser QA", 12),
        ],
        descriptions: [
          "Wireframe revisions",
          "Front-end build",
          "Accessibility QA",
          "Launch checklist",
        ],
        budget: { kind: "hours", targetPercent: 76 },
      }),
      project({
        key: "maps-platform",
        clientKey: "maple",
        name: "Maps platform retainer",
        code: "MM-RETAINER",
        description: "Monthly mapping platform retainer",
        currency: "CAD",
        roundingKind: "step",
        roundingMinutes: 30,
        roundingDirection: "up",
        roundingScope: "line",
        color: "#0D9488",
        startsOn: "2026-01-12",
        tasks: [
          task("tiles", "Map tiles", "Tile pipeline improvements", 28),
          task("api", "API integration", "Map API integration work", 34),
          task("support", "Support", "Support and bug fixes", 16),
        ],
        descriptions: [
          "Map tile pipeline",
          "API integration work",
          "Support and bug fixes",
          "Monthly planning call",
        ],
        budget: { kind: "amount", targetPercent: 102, rate: "95" },
      }),
    ],
    rates: [
      rate("workspace-hour", "workspace", null, "hour", "65", "GBP"),
      rate("workspace-day", "workspace", null, "day", "520", "GBP"),
      rate("client-thames-hour", "client", "thames", "hour", "70", "GBP"),
      rate("client-brooklyn-hour", "client", "brooklyn", "hour", "85", "USD"),
      rate("client-maple-hour", "client", "maple", "hour", "100", "CAD"),
      rate("project-launch-hour", "project", "product-launch", "hour", "80", "USD"),
      rate("project-maps-hour", "project", "maps-platform", "hour", "95", "CAD"),
      rate("task-design-system-hour", "task", "brand-refresh/design-system", "hour", "75", "GBP"),
    ],
    expenses: [
      {
        key: "font-licence",
        clientKey: "thames",
        projectKey: "brand-refresh",
        kind: "expense",
        spentOn: "2026-02-05",
        description: "Font licence",
        quantity: "1",
        unit: "item",
        unitPrice: "120",
        currency: "GBP",
        billable: true,
        notes: null,
      },
      {
        key: "print-samples",
        clientKey: "brooklyn",
        projectKey: "product-launch",
        kind: "expense",
        spentOn: "2026-02-20",
        description: "Print samples and courier",
        quantity: "1",
        unit: "item",
        unitPrice: "35",
        currency: "USD",
        billable: true,
        notes: null,
      },
      {
        key: "client-visit",
        clientKey: "thames",
        projectKey: "brand-refresh",
        kind: "mileage",
        spentOn: "2026-03-03",
        description: "Client site visit",
        quantity: "42",
        unit: "km",
        unitPrice: "0.45",
        currency: "GBP",
        billable: true,
        notes: null,
      },
    ],
    draftInvoice: {
      key: "product-launch-draft",
      projectKey: "product-launch",
      issueDate: "2026-06-01",
      periodFrom: "2026-02-02",
      periodTo: "2026-05-29",
      notes: "Product launch site — fixed price draft invoice",
      lineDescription: "Product launch site — fixed price",
    },
  },
];

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

interface ParsedDecimal {
  readonly coefficient: bigint;
  readonly scale: number;
}

function parseDecimal(value: string): ParsedDecimal {
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error(`Invalid decimal in demo seed: ${value}`);
  const [whole = "0", fraction = ""] = value.split(".");
  return { coefficient: BigInt(`${whole}${fraction}`), scale: fraction.length };
}

function roundHalfUpDivision(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new Error("Demo seed amounts must be non-negative");
  }
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return remainder * 2n >= denominator ? quotient + 1n : quotient;
}

/** `quantity × unitPrice` in minor units of a two-decimal currency, half-up. */
function multiplyDecimalToMinor(quantity: string, unitPrice: string): bigint {
  const left = parseDecimal(quantity);
  const right = parseDecimal(unitPrice);
  const coefficient = left.coefficient * right.coefficient;
  const shift = 2 - left.scale - right.scale;
  if (shift >= 0) return coefficient * 10n ** BigInt(shift);
  return roundHalfUpDivision(coefficient, 10n ** BigInt(-shift));
}

/** `seconds` of tracked time at an hourly rate in minor units of a two-decimal currency, half-up. */
function hourlySecondsToMinor(seconds: bigint, hourlyRate: string): bigint {
  const rate = parseDecimal(hourlyRate);
  const shift = 2 - rate.scale;
  const numerator = seconds * rate.coefficient * (shift >= 0 ? 10n ** BigInt(shift) : 1n);
  const denominator = 3600n * (shift >= 0 ? 1n : 10n ** BigInt(-shift));
  return roundHalfUpDivision(numerator, denominator);
}

function minorToMajorString(minor: bigint): string {
  const whole = minor / 100n;
  const fraction = minor % 100n;
  return fraction === 0n
    ? whole.toString()
    : `${whole.toString()}.${fraction.toString().padStart(2, "0")}`;
}

function addIsoDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function must<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Demo seed blueprint is missing ${label}`);
  return value;
}

function audit(userId: string, at: Date) {
  return { createdAt: at, updatedAt: at, createdBy: userId, updatedBy: userId };
}

function buildWorkspaceData(
  blueprint: WorkspaceBlueprint,
  data: {
    users: (typeof users.$inferInsert)[];
    workspaces: (typeof workspaces.$inferInsert)[];
    memberships: (typeof memberships.$inferInsert)[];
    taxProfiles: (typeof taxProfiles.$inferInsert)[];
    tags: (typeof tags.$inferInsert)[];
    clients: (typeof clients.$inferInsert)[];
    projects: (typeof projects.$inferInsert)[];
    tasks: (typeof tasks.$inferInsert)[];
    rates: (typeof rates.$inferInsert)[];
    budgets: (typeof budgets.$inferInsert)[];
    expenses: (typeof expenses.$inferInsert)[];
    timeEntries: (typeof timeEntries.$inferInsert)[];
    timeEntryTags: (typeof timeEntryTags.$inferInsert)[];
    invoices: (typeof invoices.$inferInsert)[];
    invoiceLines: (typeof invoiceLines.$inferInsert)[];
  },
): void {
  const { slug } = blueprint;
  const userId = seedUuid("user", blueprint.user.email);
  const workspaceId = seedUuid("workspace", slug);

  data.users.push({
    id: userId,
    name: blueprint.user.name,
    email: blueprint.user.email,
    email_verified: true,
    image: null,
    locale: blueprint.defaultLocale,
    time_zone: blueprint.user.timeZone,
    created_at: SEEDED_AT,
    updated_at: SEEDED_AT,
  });

  data.workspaces.push({
    id: workspaceId,
    name: blueprint.name,
    slug,
    defaultCurrency: blueprint.defaultCurrency,
    defaultTimeZone: blueprint.defaultTimeZone,
    defaultLocale: blueprint.defaultLocale,
    settings: {},
    ...audit(userId, SEEDED_AT),
  });

  data.memberships.push({
    id: seedUuid("membership", slug, userId),
    workspaceId,
    userId,
    role: "owner",
    ...audit(userId, SEEDED_AT),
  });

  let defaultTaxProfileId: string | null = null;
  for (const profile of blueprint.taxProfiles) {
    const id = seedUuid("tax-profile", slug, profile.key);
    defaultTaxProfileId ??= id;
    data.taxProfiles.push({
      id,
      workspaceId,
      name: profile.name,
      packId: profile.packId,
      country: profile.country,
      config: profile.config,
      isDefault: defaultTaxProfileId === id,
      ...audit(userId, SEEDED_AT),
    });
  }

  const tagIdByKey = new Map<string, string>();
  for (const tag of blueprint.tags) {
    const id = seedUuid("tag", slug, tag.key);
    tagIdByKey.set(tag.key, id);
    data.tags.push({
      id,
      workspaceId,
      name: tag.name,
      color: tag.color,
      ...audit(userId, SEEDED_AT),
    });
  }

  const clientIdByKey = new Map<string, string>();
  for (const clientBlueprint of blueprint.clients) {
    const id = seedUuid("client", slug, clientBlueprint.key);
    clientIdByKey.set(clientBlueprint.key, id);
    data.clients.push({
      id,
      workspaceId,
      name: clientBlueprint.name,
      legalName: clientBlueprint.legalName,
      kind: clientBlueprint.kind,
      country: clientBlueprint.country,
      vatId: clientBlueprint.vatId,
      taxCode: clientBlueprint.taxCode,
      email: clientBlueprint.email,
      phone: clientBlueprint.phone,
      addressLine1: clientBlueprint.addressLine1,
      addressLine2: clientBlueprint.addressLine2,
      postalCode: clientBlueprint.postalCode,
      city: clientBlueprint.city,
      province: clientBlueprint.province,
      pec: clientBlueprint.pec,
      sdiCode: clientBlueprint.sdiCode,
      isWithholdingAgent: clientBlueprint.isWithholdingAgent,
      currency: clientBlueprint.currency,
      billingMode: clientBlueprint.billingMode,
      fixedAmountMinor: clientBlueprint.fixedAmount?.minor ?? null,
      fixedAmountCurrency: clientBlueprint.fixedAmount?.currency ?? null,
      hoursPerDay: clientBlueprint.hoursPerDay,
      halfDayMaxHours: clientBlueprint.halfDayMaxHours,
      roundingKind: clientBlueprint.roundingKind,
      roundingMinutes: clientBlueprint.roundingMinutes,
      roundingDirection: clientBlueprint.roundingDirection,
      roundingScope: clientBlueprint.roundingScope,
      paymentTermsDays: clientBlueprint.paymentTermsDays,
      notes: clientBlueprint.notes,
      ...audit(userId, SEEDED_AT),
    });
  }

  const projectIdByKey = new Map<string, string>();
  const projectById = new Map<string, { blueprint: ProjectBlueprint; id: string }>();
  const taskIdByKey = new Map<string, string>();
  const resolvedTasksByProjectId = new Map<string, string[]>();

  for (const projectBlueprint of blueprint.projects) {
    const clientId = must(
      clientIdByKey.get(projectBlueprint.clientKey),
      `client ${projectBlueprint.clientKey}`,
    );
    const id = seedUuid("project", slug, projectBlueprint.key);
    projectIdByKey.set(projectBlueprint.key, id);
    projectById.set(id, { blueprint: projectBlueprint, id });
    data.projects.push({
      id,
      workspaceId,
      clientId,
      name: projectBlueprint.name,
      code: projectBlueprint.code,
      description: projectBlueprint.description,
      currency: projectBlueprint.currency,
      billingMode: projectBlueprint.billingMode,
      fixedAmountMinor: projectBlueprint.fixedAmount?.minor ?? null,
      fixedAmountCurrency: projectBlueprint.fixedAmount?.currency ?? null,
      hoursPerDay: projectBlueprint.hoursPerDay,
      halfDayMaxHours: projectBlueprint.halfDayMaxHours,
      roundingKind: projectBlueprint.roundingKind,
      roundingMinutes: projectBlueprint.roundingMinutes,
      roundingDirection: projectBlueprint.roundingDirection,
      roundingScope: projectBlueprint.roundingScope,
      isBillable: projectBlueprint.isBillable,
      color: projectBlueprint.color,
      startsOn: projectBlueprint.startsOn,
      endsOn: projectBlueprint.endsOn,
      ...audit(userId, SEEDED_AT),
    });

    const taskIds: string[] = [];
    for (const [position, taskBlueprint] of projectBlueprint.tasks.entries()) {
      const taskId = seedUuid("task", slug, projectBlueprint.key, taskBlueprint.key);
      taskIdByKey.set(`${projectBlueprint.key}/${taskBlueprint.key}`, taskId);
      taskIds.push(taskId);
      data.tasks.push({
        id: taskId,
        workspaceId,
        projectId: id,
        name: taskBlueprint.name,
        description: taskBlueprint.description,
        estimateSeconds: BigInt(taskBlueprint.estimateHours) * 3600n,
        isBillable: taskBlueprint.isBillable,
        position,
        ...audit(userId, SEEDED_AT),
      });
    }
    resolvedTasksByProjectId.set(id, taskIds);
  }

  for (const rateBlueprint of blueprint.rates) {
    const amount = rateBlueprint.amount;
    let clientId: string | null = null;
    let projectId: string | null = null;
    let taskId: string | null = null;
    if (rateBlueprint.scope === "client") {
      clientId = must(
        clientIdByKey.get(rateBlueprint.targetKey ?? ""),
        `client rate target ${rateBlueprint.targetKey ?? ""}`,
      );
    } else if (rateBlueprint.scope === "project") {
      projectId = must(
        projectIdByKey.get(rateBlueprint.targetKey ?? ""),
        `project rate target ${rateBlueprint.targetKey ?? ""}`,
      );
    } else if (rateBlueprint.scope === "task") {
      taskId = must(
        taskIdByKey.get(rateBlueprint.targetKey ?? ""),
        `task rate target ${rateBlueprint.targetKey ?? ""}`,
      );
    }
    data.rates.push({
      id: seedUuid("rate", slug, rateBlueprint.key),
      workspaceId,
      scope: rateBlueprint.scope,
      clientId,
      projectId,
      taskId,
      unit: rateBlueprint.unit,
      amount,
      currency: rateBlueprint.currency,
      ...audit(userId, SEEDED_AT),
    });
  }

  for (const expenseBlueprint of blueprint.expenses) {
    const clientId =
      expenseBlueprint.clientKey === null
        ? null
        : must(clientIdByKey.get(expenseBlueprint.clientKey), `expense client`);
    const projectId =
      expenseBlueprint.projectKey === null
        ? null
        : must(projectIdByKey.get(expenseBlueprint.projectKey), `expense project`);
    const amountMinor = multiplyDecimalToMinor(
      expenseBlueprint.quantity,
      expenseBlueprint.unitPrice,
    );
    const spentAt = new Date(`${expenseBlueprint.spentOn}T18:00:00.000Z`);
    data.expenses.push({
      id: seedUuid("expense", slug, expenseBlueprint.key),
      workspaceId,
      clientId,
      projectId,
      taskId: null,
      kind: expenseBlueprint.kind,
      spentOn: expenseBlueprint.spentOn,
      description: expenseBlueprint.description,
      quantity: expenseBlueprint.quantity,
      unit: expenseBlueprint.unit,
      unitPriceAmount: expenseBlueprint.unitPrice,
      unitPriceCurrency: expenseBlueprint.currency,
      amountMinor,
      amountCurrency: expenseBlueprint.currency,
      billable: expenseBlueprint.billable,
      notes: expenseBlueprint.notes,
      ...audit(userId, spentAt),
    });
  }

  const rng = createSeededRandom(`${DEMO_SEED}:${slug}`);
  const projectsList = blueprint.projects.map((projectBlueprint) => {
    const id = must(projectIdByKey.get(projectBlueprint.key), `project ${projectBlueprint.key}`);
    const taskIds = must(
      resolvedTasksByProjectId.get(id),
      `tasks of project ${projectBlueprint.key}`,
    );
    return { blueprint: projectBlueprint, id, taskIds };
  });
  const billableSecondsByProject = new Map<string, bigint>();
  const tagIds = blueprint.tags.map((tagBlueprint) =>
    must(tagIdByKey.get(tagBlueprint.key), `tag ${tagBlueprint.key}`),
  );
  let entrySerial = 0;
  let workDayIndex = 0;
  const adminDescription =
    blueprint.defaultLocale === "it"
      ? "Amministrazione — email, fatture e pianificazione"
      : "Admin — email, invoicing and planning";

  function addEntry(input: {
    readonly projectId: string | null;
    readonly taskId: string | null;
    readonly description: string;
    readonly startedAt: Date;
    readonly minutes: number;
    readonly billable: boolean;
  }): void {
    const endedAt = new Date(input.startedAt.getTime() + input.minutes * 60_000);
    const entryId = seedUuid("time-entry", slug, entrySerial);
    entrySerial += 1;
    const durationSeconds = BigInt(input.minutes) * 60n;
    data.timeEntries.push({
      id: entryId,
      workspaceId,
      userId,
      projectId: input.projectId,
      taskId: input.taskId,
      description: input.description,
      startedAt: input.startedAt,
      endedAt,
      durationSeconds,
      billable: input.billable,
      source: input.billable && rng.chance(0.25) ? "desktop" : "web",
      createdBy: userId,
      updatedBy: userId,
      createdAt: endedAt,
      updatedAt: endedAt,
    });
    if (input.projectId !== null && input.billable) {
      const previous = billableSecondsByProject.get(input.projectId) ?? 0n;
      billableSecondsByProject.set(input.projectId, previous + durationSeconds);
    }
    if (input.projectId !== null && tagIds.length > 0 && rng.chance(0.45)) {
      data.timeEntryTags.push({
        workspaceId,
        timeEntryId: entryId,
        tagId: rng.pick(tagIds),
        createdAt: endedAt,
      });
    }
  }

  for (
    let day = new Date(ENTRIES_FROM);
    day.getTime() <= ENTRIES_TO.getTime();
    day = addUtcDays(day, 1)
  ) {
    const weekday = day.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const currentWorkDay = workDayIndex;
    workDayIndex += 1;
    if (rng.chance(0.06)) continue;

    let cursorMinutes = 8 * 60 + rng.integer(0, 4) * 15;
    const entryCount = rng.integer(1, 3);
    for (let entryNumber = 0; entryNumber < entryCount; entryNumber += 1) {
      if (cursorMinutes >= 18 * 60) break;
      const resolved =
        entryNumber === 0
          ? must(projectsList[currentWorkDay % projectsList.length], "project rotation")
          : rng.pick(projectsList);
      const taskId = rng.pick(resolved.taskIds);
      const minutes = Math.min(rng.integer(2, 10) * 15, 19 * 60 + 30 - cursorMinutes);
      if (minutes < 30) break;
      addEntry({
        projectId: resolved.id,
        taskId,
        description: rng.pick(resolved.blueprint.descriptions),
        startedAt: new Date(day.getTime() + cursorMinutes * 60_000),
        minutes,
        billable: true,
      });
      cursorMinutes += minutes + rng.integer(1, 4) * 10;
    }

    if (currentWorkDay % 11 === 4 && cursorMinutes + 30 <= 20 * 60 + 30) {
      addEntry({
        projectId: null,
        taskId: null,
        description: adminDescription,
        startedAt: new Date(day.getTime() + cursorMinutes * 60_000),
        minutes: 30,
        billable: false,
      });
    }
  }

  for (const resolved of projectsList) {
    const budgetBlueprint = resolved.blueprint.budget;
    if (budgetBlueprint === null) continue;
    const consumedSeconds = billableSecondsByProject.get(resolved.id) ?? 0n;
    const targetPercent = BigInt(budgetBlueprint.targetPercent);
    const budgetId = seedUuid("budget", slug, resolved.blueprint.key);
    if (budgetBlueprint.kind === "hours") {
      const seconds = (consumedSeconds * 100n + targetPercent - 1n) / targetPercent;
      data.budgets.push({
        id: budgetId,
        workspaceId,
        projectId: resolved.id,
        kind: "hours",
        seconds,
        amountMinor: null,
        amountCurrency: null,
        thresholds: ["0.8000", "1.0000"],
        ...audit(userId, SEEDED_AT),
      });
    } else {
      const consumedMinor = hourlySecondsToMinor(consumedSeconds, budgetBlueprint.rate);
      const amountMinor = (consumedMinor * 100n + targetPercent - 1n) / targetPercent;
      data.budgets.push({
        id: budgetId,
        workspaceId,
        projectId: resolved.id,
        kind: "amount",
        seconds: null,
        amountMinor,
        amountCurrency: resolved.blueprint.currency,
        thresholds: ["0.8000", "1.0000"],
        ...audit(userId, SEEDED_AT),
      });
    }
  }

  const draft = blueprint.draftInvoice;
  const invoiceProject = must(
    projectById.get(
      must(projectIdByKey.get(draft.projectKey), `invoice project ${draft.projectKey}`),
    ),
    `invoice project ${draft.projectKey}`,
  );
  const fixedAmount = invoiceProject.blueprint.fixedAmount;
  if (fixedAmount === null) {
    throw new Error(`Draft invoice project ${draft.projectKey} needs a fixed amount`);
  }
  const invoiceClient = must(
    blueprint.clients.find(
      (clientBlueprint) => clientBlueprint.key === invoiceProject.blueprint.clientKey,
    ),
    `invoice client ${invoiceProject.blueprint.clientKey}`,
  );
  const invoiceIssuedAt = new Date(`${draft.issueDate}T09:00:00.000Z`);
  const invoiceId = seedUuid("invoice", slug, draft.key);
  const invoiceCurrency = invoiceProject.blueprint.currency;
  data.invoices.push({
    id: invoiceId,
    workspaceId,
    clientId: must(clientIdByKey.get(invoiceClient.key), `invoice client id`),
    taxProfileId: defaultTaxProfileId,
    status: "draft",
    documentKind: "invoice",
    issueDate: draft.issueDate,
    periodFrom: draft.periodFrom,
    periodTo: draft.periodTo,
    currency: invoiceCurrency,
    number: null,
    numberYear: null,
    numberSequence: null,
    issuedAt: null,
    voidedAt: null,
    voidReason: null,
    clientSnapshot: {
      name: invoiceClient.name,
      legalName: invoiceClient.legalName,
      country: invoiceClient.country,
      vatId: invoiceClient.vatId,
      taxCode: invoiceClient.taxCode,
      email: invoiceClient.email,
      addressLine1: invoiceClient.addressLine1,
      postalCode: invoiceClient.postalCode,
      city: invoiceClient.city,
      province: invoiceClient.province,
      pec: invoiceClient.pec,
      sdiCode: invoiceClient.sdiCode,
      currency: invoiceClient.currency,
    },
    notes: draft.notes,
    paymentTermsDays: invoiceClient.paymentTermsDays,
    dueDate: addIsoDays(draft.issueDate, invoiceClient.paymentTermsDays),
    subtotalMinor: null,
    taxTotalMinor: null,
    withholdingTotalMinor: null,
    totalMinor: null,
    netPayableMinor: null,
    computationJson: null,
    computationFormattedJson: null,
    computationHash: null,
    packId: null,
    packVersion: null,
    parametersId: null,
    parametersEffectiveFrom: null,
    computedAt: null,
    issuedBy: null,
    voidedBy: null,
    createdBy: userId,
    updatedBy: userId,
    createdAt: invoiceIssuedAt,
    updatedAt: invoiceIssuedAt,
  });
  data.invoiceLines.push({
    id: seedUuid("invoice-line", slug, draft.key, 0),
    workspaceId,
    invoiceId,
    position: 0,
    kind: "service",
    projectId: invoiceProject.id,
    taskId: null,
    expenseId: null,
    description: draft.lineDescription,
    quantity: "1",
    unit: "lump-sum",
    unitPriceAmount: minorToMajorString(fixedAmount.minor),
    unitPriceCurrency: invoiceCurrency,
    treatmentKind: "standard",
    treatmentRate: null,
    treatmentReference: null,
    amountMinor: fixedAmount.minor,
    amountCurrency: invoiceCurrency,
    ...audit(userId, invoiceIssuedAt),
  });
}

/**
 * Build the complete deterministic demo dataset in memory. Calling this twice returns identical
 * rows: fixed blueprint values, seeded RNG for entries and SHA-256 derived ids and timestamps.
 */
export function buildDemoSeedData(): DemoSeedData {
  const data = {
    users: [] as (typeof users.$inferInsert)[],
    workspaces: [] as (typeof workspaces.$inferInsert)[],
    memberships: [] as (typeof memberships.$inferInsert)[],
    taxProfiles: [] as (typeof taxProfiles.$inferInsert)[],
    tags: [] as (typeof tags.$inferInsert)[],
    clients: [] as (typeof clients.$inferInsert)[],
    projects: [] as (typeof projects.$inferInsert)[],
    tasks: [] as (typeof tasks.$inferInsert)[],
    rates: [] as (typeof rates.$inferInsert)[],
    budgets: [] as (typeof budgets.$inferInsert)[],
    expenses: [] as (typeof expenses.$inferInsert)[],
    timeEntries: [] as (typeof timeEntries.$inferInsert)[],
    timeEntryTags: [] as (typeof timeEntryTags.$inferInsert)[],
    invoices: [] as (typeof invoices.$inferInsert)[],
    invoiceLines: [] as (typeof invoiceLines.$inferInsert)[],
  };

  for (const blueprint of WORKSPACES) {
    buildWorkspaceData(blueprint, data);
  }

  return data;
}
