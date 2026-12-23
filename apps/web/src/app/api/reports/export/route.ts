import { PROBLEM_TYPES, can, httpProblem, toProblem } from "@fairhour/api";
import { localDateOf } from "@fairhour/core";
import { UserProfiles, forWorkspace } from "@fairhour/db";
import { parseTimesheet, renderTimesheet } from "@fairhour/pdf";

import {
  parseReportExportRequest,
  reportExportFileName,
} from "@/features/reports/export/export-request";
import { loadReportExportData } from "@/features/reports/export/report-export-data";
import { buildReportCsv, buildReportTimesheet } from "@/features/reports/export/timesheet";
import { getDatabase } from "@/lib/db";
import { logger } from "@/lib/trpc/logger";
import { createSessionResolver } from "@/lib/trpc/session";

// Downloads depend on the session, the active filters and live workspace data: never cache.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function pdfBody(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  try {
    const resolved = await createSessionResolver().resolve(request);
    if (resolved.session === null) {
      throw httpProblem(401, PROBLEM_TYPES.unauthorized, "Authentication required");
    }
    if (resolved.workspace === null) {
      throw httpProblem(403, PROBLEM_TYPES.forbidden, "No workspace selected");
    }
    if (!can(resolved.workspace.role, "reports:read")) {
      throw httpProblem(403, PROBLEM_TYPES.forbidden, "Your role does not allow report exports");
    }

    const database = getDatabase();
    const profile = await new UserProfiles(database.db).get(resolved.session.userId);
    const today = localDateOf(new Date().toISOString(), profile.timeZone);
    const parsed = parseReportExportRequest(url.searchParams, today);
    if (parsed.filters.from > parsed.filters.to) {
      throw httpProblem(
        400,
        PROBLEM_TYPES.badRequest,
        "The start date must not be after the end date",
      );
    }

    const scope = forWorkspace(database.db, {
      workspaceId: resolved.workspace.id,
      userId: resolved.session.userId,
      membershipId: resolved.workspace.membershipId,
      role: resolved.workspace.role,
    });
    const data = await loadReportExportData({
      scope,
      profile,
      filters: parsed.filters,
      locale: parsed.locale,
    });
    const headers = new Headers({
      "Content-Disposition": `attachment; filename="${reportExportFileName(parsed.format, parsed.filters)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });

    if (parsed.format === "csv") {
      headers.set("Content-Type", "text/csv; charset=utf-8");
      return new Response(buildReportCsv(data), { headers });
    }

    headers.set("Content-Type", "application/pdf");
    const timesheet = parseTimesheet(buildReportTimesheet(data));
    const bytes = renderTimesheet(timesheet);
    return new Response(pdfBody(bytes), { headers });
  } catch (error) {
    const { status, body } = toProblem(error, url.pathname);
    if (status >= 500) {
      logger.error({ method: "GET", path: url.pathname, status }, "report export failed");
    }
    return new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/problem+json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
}
