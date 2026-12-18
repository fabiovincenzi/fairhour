import { CoreError } from "@fairhour/core";
import { TaxEngineError } from "@fairhour/tax-core";
import { ZodError } from "zod";

/** RFC 9457 `application/problem+json` media type. */
export const PROBLEM_CONTENT_TYPE = "application/problem+json";

/** Base URI of the problem types this API defines. */
const PROBLEM_BASE = "https://fairhour.dev/problems/";

/**
 * The problem type identifiers. A client can branch on `type` without parsing `title` or
 * `detail`; the URIs are stable, even though this version of the server does not serve them yet.
 */
export const PROBLEM_TYPES = {
  badRequest: `${PROBLEM_BASE}bad-request`,
  unauthorized: `${PROBLEM_BASE}unauthorized`,
  forbidden: `${PROBLEM_BASE}forbidden`,
  notFound: `${PROBLEM_BASE}not-found`,
  methodNotAllowed: `${PROBLEM_BASE}method-not-allowed`,
  conflict: `${PROBLEM_BASE}conflict`,
  validation: `${PROBLEM_BASE}validation`,
  internal: `${PROBLEM_BASE}internal`,
} as const;

export type ProblemType = (typeof PROBLEM_TYPES)[keyof typeof PROBLEM_TYPES];

/** One field-level validation failure; `path` is a JSON Pointer to the offending value. */
export interface ProblemIssue {
  readonly pointer: string;
  readonly code: string;
  readonly detail: string;
}

/** The body of an RFC 9457 problem response. Money, ids and values never appear here. */
export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly errors?: readonly ProblemIssue[];
}

/**
 * An expected HTTP failure. Handlers throw it (or a domain error) and {@link problemResponse}
 * turns it into a response, so the error format stays identical everywhere.
 */
export class HttpProblem extends Error {
  override readonly name = "HttpProblem";
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly errors: readonly ProblemIssue[] | undefined;

  constructor(
    status: number,
    type: ProblemType,
    title: string,
    detail?: string,
    errors?: readonly ProblemIssue[],
  ) {
    super(detail ?? title);
    this.status = status;
    this.type = type;
    this.title = title;
    this.detail = detail;
    this.errors = errors;
  }
}

const TITLES: Readonly<Record<number, string>> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  422: "Unprocessable Content",
  500: "Internal Server Error",
};

function titleFor(status: number): string {
  return TITLES[status] ?? "Error";
}

/** `a[0].b` -> `/a/0/b`, the JSON Pointer form of a zod issue path. */
export function jsonPointer(path: readonly (string | number)[]): string {
  if (path.length === 0) return "";
  return path
    .map((segment) => `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("");
}

function validationIssues(error: ZodError): readonly ProblemIssue[] {
  return error.issues.map((issue) => ({
    pointer: jsonPointer(
      issue.path.map((segment) => (typeof segment === "number" ? segment : String(segment))),
    ),
    code: issue.code,
    detail: issue.message,
  }));
}

const DOMAIN_STATUS: Readonly<
  Record<string, { readonly status: number; readonly type: ProblemType }>
> = {
  "not-found": { status: 404, type: PROBLEM_TYPES.notFound },
  "referenced-row": { status: 409, type: PROBLEM_TYPES.conflict },
  conflict: { status: 409, type: PROBLEM_TYPES.conflict },
  "constraint-violation": { status: 422, type: PROBLEM_TYPES.validation },
  "invalid-workspace-context": { status: 500, type: PROBLEM_TYPES.internal },
  "last-owner": { status: 409, type: PROBLEM_TYPES.conflict },
  "invalid-invitation": { status: 422, type: PROBLEM_TYPES.validation },
};

interface CodedError {
  readonly code: string;
  readonly message: string;
}

/** A repository error reaches the REST layer through its stable `code`, not its class name. */
function isCodedError(error: unknown): error is CodedError {
  return (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code in DOMAIN_STATUS
  );
}

function coreStatus(code: string): number {
  switch (code) {
    case "missing-rate":
      return 404;
    case "duplicate-exchange-rate":
      return 409;
    case "missing-clock":
      return 500;
    default:
      return 400;
  }
}

function taxStatus(code: string): number {
  switch (code) {
    case "invalid-input":
    case "invalid-config":
    case "invalid-options":
    case "unsupported-input":
    case "parameters-not-found":
    case "invalid-iso-date":
      return 422;
    default:
      return 500;
  }
}

const INTERNAL_DETAIL = "The server could not complete the request";

/** Map any thrown value to an HTTP status and an RFC 9457 body, without leaking internals. */
export function toProblem(
  error: unknown,
  instance?: string,
): { readonly status: number; readonly body: ProblemDetails } {
  const withInstance = (_status: number, body: ProblemDetails): ProblemDetails =>
    instance === undefined ? body : { ...body, instance };

  if (error instanceof HttpProblem) {
    const { errors, detail } = error;
    return {
      status: error.status,
      body: withInstance(error.status, {
        type: error.type,
        title: error.title,
        status: error.status,
        ...(detail === undefined ? {} : { detail }),
        ...(errors === undefined ? {} : { errors }),
      }),
    };
  }

  if (error instanceof ZodError) {
    return {
      status: 422,
      body: withInstance(422, {
        type: PROBLEM_TYPES.validation,
        title: titleFor(422),
        status: 422,
        detail: "The request does not match the API schema",
        errors: validationIssues(error),
      }),
    };
  }

  if (error instanceof TaxEngineError) {
    const status = taxStatus(error.code);
    return {
      status,
      body: withInstance(status, {
        type: status === 500 ? PROBLEM_TYPES.internal : PROBLEM_TYPES.validation,
        title: titleFor(status),
        status,
        detail: status === 500 ? INTERNAL_DETAIL : error.message,
      }),
    };
  }

  if (error instanceof CoreError) {
    const status = coreStatus(error.code);
    return {
      status,
      body: withInstance(status, {
        type:
          status === 500
            ? PROBLEM_TYPES.internal
            : status === 404
              ? PROBLEM_TYPES.notFound
              : status === 409
                ? PROBLEM_TYPES.conflict
                : PROBLEM_TYPES.badRequest,
        title: titleFor(status),
        status,
        detail: status === 500 ? INTERNAL_DETAIL : error.message,
      }),
    };
  }

  if (isCodedError(error)) {
    const mapped = DOMAIN_STATUS[error.code];
    if (mapped !== undefined) {
      return {
        status: mapped.status,
        body: withInstance(mapped.status, {
          type: mapped.type,
          title: titleFor(mapped.status),
          status: mapped.status,
          detail: mapped.status === 500 ? INTERNAL_DETAIL : error.message,
        }),
      };
    }
  }

  return {
    status: 500,
    body: withInstance(500, {
      type: PROBLEM_TYPES.internal,
      title: titleFor(500),
      status: 500,
      detail: INTERNAL_DETAIL,
    }),
  };
}

/** Serialize a problem as an `application/problem+json` response. */
export function problemResponse(error: unknown, instance?: string): Response {
  const problem = toProblem(error, instance);
  return new Response(JSON.stringify(problem.body), {
    status: problem.status,
    headers: {
      "content-type": `${PROBLEM_CONTENT_TYPE}; charset=utf-8`,
      "cache-control": "no-store",
    },
  });
}

/** Build a `HttpProblem` with the conventional title for its status. */
export function httpProblem(
  status: number,
  type: ProblemType,
  detail?: string,
  errors?: readonly ProblemIssue[],
): HttpProblem {
  return new HttpProblem(status, type, titleFor(status), detail, errors);
}
