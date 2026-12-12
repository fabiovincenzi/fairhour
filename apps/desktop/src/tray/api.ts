import type { ApiClient } from "../lib/api/client";
import {
  findRunningEntry,
  projectPageSchema,
  timeEntryDtoSchema,
  timeEntryPageSchema,
} from "./model";
import type { RunningTimer, TrayProject } from "./model";

/** A failed call to the Fairhour REST API, carrying the HTTP status for callers that care. */
export class TrayApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "TrayApiError";
    this.status = status;
  }
}

/** The server operations the tray timer needs. */
export interface TrayApi {
  listProjects(): Promise<readonly TrayProject[]>;
  runningTimer(): Promise<RunningTimer | null>;
  start(projectId: string | null, startedAt: string): Promise<RunningTimer>;
  stop(entryId: string, endedAt: string): Promise<void>;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const problem = JSON.parse(text) as { detail?: unknown; title?: unknown };
      if (typeof problem.detail === "string") detail = problem.detail;
      else if (typeof problem.title === "string") detail = problem.title;
    } catch {
      // Not a problem+json body: keep the status text.
    }
    throw new TrayApiError(response.status, detail === "" ? "Request failed" : detail);
  }
  if (text === "") return null;
  return JSON.parse(text) as unknown;
}

function runningFromEntry(entry: {
  readonly id: string;
  readonly projectId: string | null;
  readonly startedAt: string;
}): RunningTimer {
  return { entryId: entry.id, projectId: entry.projectId, startedAt: entry.startedAt };
}

/** Builds the tray API on the authenticated client the desktop app uses for its server. */
export function createTrayApi(client: ApiClient): TrayApi {
  return {
    async listProjects() {
      const page = projectPageSchema.parse(
        await readJson(await client.request("/api/v1/projects?limit=200")),
      );
      return page.items
        .filter((project) => project.archivedAt === null)
        .map((project) => ({ id: project.id, name: project.name }));
    },

    async runningTimer() {
      const page = timeEntryPageSchema.parse(
        await readJson(await client.request("/api/v1/time-entries?limit=200")),
      );
      const entry = findRunningEntry(page.items);
      return entry === null ? null : runningFromEntry(entry);
    },

    async start(projectId, startedAt) {
      const entry = timeEntryDtoSchema.parse(
        await readJson(
          await client.request("/api/v1/time-entries", {
            method: "POST",
            headers: JSON_HEADERS,
            body: JSON.stringify({
              projectId,
              taskId: null,
              description: "",
              startedAt,
              endedAt: null,
              billable: true,
              source: "desktop",
            }),
          }),
        ),
      );
      return runningFromEntry(entry);
    },

    async stop(entryId, endedAt) {
      await readJson(
        await client.request(`/api/v1/time-entries/${entryId}`, {
          method: "PATCH",
          headers: JSON_HEADERS,
          body: JSON.stringify({ endedAt }),
        }),
      );
    },
  };
}
