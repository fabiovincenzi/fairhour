import { createDatabaseClient, parseEnv } from "@fairhour/db";

/** Fixed calendar day the flow runs on, keeping reports, invoices and file names deterministic. */
export const FLOW_DATE = "2026-03-02";

/** The fixed clock the browser sees: a Monday in the report and invoice period, after the work. */
export const FLOW_CLOCK = new Date("2026-03-02T12:00:00.000Z");

export const FLOW_PERIOD = { from: "2026-03-01", to: "2026-03-31" } as const;

export const FLOW_CLIENT = {
  name: "Acme Studio",
  currency: "EUR",
  hourlyRate: "80",
} as const;

export const FLOW_PROJECT = { name: "Website redesign" } as const;

export const FLOW_ENTRY = {
  description: "Design review",
  start: "2026-03-02T09:00",
  end: "2026-03-02T10:30",
} as const;

/** 1.5 billable hours at €80.00 with the seeded generic pack's 20% VAT. */
export const FLOW_AMOUNTS = {
  net: "€120.00",
  vat: "€24.00",
  total: "€144.00",
} as const;

/** The generic pack configuration: a plain 20% VAT, so the computation is easy to assert. */
const TAX_PROFILE_CONFIG = {
  taxLabel: "VAT",
  tax: { kind: "rate", rate: "20" },
  reverseCharge: { mode: "off" },
  rounding: { mode: "halfUp", taxScope: "per-document" },
} as const;

/** Seed the workspace's default tax profile for the freshly signed-up user. */
export async function seedDefaultTaxProfile(email: string): Promise<void> {
  const database = createDatabaseClient(parseEnv());
  try {
    const [membership] = await database.sql<{ workspace_id: string; user_id: string }[]>`
      select m.workspace_id, m.user_id
      from memberships m
      join users u on u.id = m.user_id
      where u.email = ${email}
      limit 1
    `;
    if (membership === undefined) throw new Error("Signed-in user has no workspace");

    const [existing] = await database.sql<{ id: string }[]>`
      select id
      from tax_profiles
      where workspace_id = ${membership.workspace_id}
        and is_default = true
        and archived_at is null
      limit 1
    `;
    if (existing !== undefined) return;

    await database.sql`
      insert into tax_profiles
        (workspace_id, name, pack_id, country, config, is_default, created_by, updated_by)
      values (
        ${membership.workspace_id},
        'Default',
        'generic',
        'IT',
        ${JSON.stringify(TAX_PROFILE_CONFIG)}::jsonb,
        true,
        ${membership.user_id},
        ${membership.user_id}
      )
    `;
  } finally {
    await database.close();
  }
}

/** Seed the workspace's default hourly rate; the client's own rate overrides it on the invoice. */
export async function seedDefaultWorkspaceRate(email: string): Promise<void> {
  const database = createDatabaseClient(parseEnv());
  try {
    const [membership] = await database.sql<{ workspace_id: string; user_id: string }[]>`
      select m.workspace_id, m.user_id
      from memberships m
      join users u on u.id = m.user_id
      where u.email = ${email}
      limit 1
    `;
    if (membership === undefined) throw new Error("Signed-in user has no workspace");

    const [existing] = await database.sql<{ id: string }[]>`
      select id
      from rates
      where workspace_id = ${membership.workspace_id}
        and scope = 'workspace'
        and unit = 'hour'
        and archived_at is null
      limit 1
    `;
    if (existing !== undefined) return;

    await database.sql`
      insert into rates (workspace_id, scope, unit, amount, currency, created_by, updated_by)
      values (
        ${membership.workspace_id},
        'workspace',
        'hour',
        '100',
        'EUR',
        ${membership.user_id},
        ${membership.user_id}
      )
    `;
  } finally {
    await database.close();
  }
}

/** Look up the client the flow created through the UI, for the filtered report URL. */
export async function clientIdByName(email: string, name: string): Promise<string> {
  const database = createDatabaseClient(parseEnv());
  try {
    const [row] = await database.sql<{ id: string }[]>`
      select c.id
      from clients c
      join memberships m on m.workspace_id = c.workspace_id
      join users u on u.id = m.user_id
      where u.email = ${email}
        and c.name = ${name}
        and c.archived_at is null
      limit 1
    `;
    if (row === undefined) throw new Error(`Client "${name}" was not found`);
    return row.id;
  } finally {
    await database.close();
  }
}

/** The report URL with the fixed period and client filter used by the export assertions. */
export function reportPath(clientId: string): string {
  const params = new URLSearchParams({
    period: "custom",
    from: FLOW_PERIOD.from,
    to: FLOW_PERIOD.to,
    groupBy: "day",
    clientId,
  });
  return `/reports?${params.toString()}`;
}
