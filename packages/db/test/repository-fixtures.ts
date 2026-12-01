import { randomUUID } from "node:crypto";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import type { TestDatabase } from "./harness.ts";

interface IdRow {
  id: string;
}

function requireRow(row: IdRow | undefined, entity: string): IdRow {
  if (row === undefined) throw new Error(`${entity} insert returned no row`);
  return row;
}

export async function createUser(database: TestDatabase): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email)
    values (${id}, 'Repository Test User', ${`${id}@example.com`})
  `;
  return id;
}

export async function createWorkspace(database: TestDatabase, label: string): Promise<string> {
  const slug = `${label.toLowerCase()}-${randomUUID().slice(0, 8)}`;
  const rows = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  return requireRow(rows[0], "workspace").id;
}

export async function createMembership(
  database: TestDatabase,
  workspaceId: string,
  userId: string,
  role: WorkspaceContext["role"] = "owner",
): Promise<WorkspaceContext> {
  const rows = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role})
    returning id
  `;
  return {
    workspaceId,
    userId,
    membershipId: requireRow(rows[0], "membership").id,
    role,
  };
}

export async function createClient(database: TestDatabase, workspaceId: string): Promise<string> {
  const rows = await database.sql<IdRow[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${workspaceId}, ${`Client ${randomUUID()}`}, 'IT', 'EUR')
    returning id
  `;
  return requireRow(rows[0], "client").id;
}

export async function createProject(
  database: TestDatabase,
  workspaceId: string,
  clientId: string,
): Promise<string> {
  const rows = await database.sql<IdRow[]>`
    insert into projects (workspace_id, client_id, name, currency)
    values (${workspaceId}, ${clientId}, ${`Project ${randomUUID()}`}, 'EUR')
    returning id
  `;
  return requireRow(rows[0], "project").id;
}

export async function createTask(
  database: TestDatabase,
  workspaceId: string,
  projectId: string,
): Promise<string> {
  const rows = await database.sql<IdRow[]>`
    insert into tasks (workspace_id, project_id, name)
    values (${workspaceId}, ${projectId}, ${`Task ${randomUUID()}`})
    returning id
  `;
  return requireRow(rows[0], "task").id;
}
