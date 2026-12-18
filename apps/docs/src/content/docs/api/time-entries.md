---
title: "Time entries"
description: "Time entries endpoints of the Fairhour public REST API."
sidebar:
  order: 7
---

<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->
<!-- openapi-sha256: 281899f319fcca4cbd146c2e1ff36589f4e3e97b69c9d0f4e0c1fea11776480f -->

The **Time entries** endpoints of the public REST API. Paths are relative to
`https://fairhour.example/api/v1`. Most requests need a token: see
[Authentication](/fairhour/api/authentication/) for the header and the error responses.

## List time entries

`GET /api/v1/time-entries`

Parameters:

- `limit` (query, optional): integer
- `cursor` (query, optional): string
- `includeDeleted` (query, optional): "true" | "false"
- `from` (query, optional): string (date-time)
- `to` (query, optional): string (date-time)
- `userId` (query, optional): string
- `projectId` (query, optional): string (uuid)
- `taskId` (query, optional): string (uuid)
- `billable` (query, optional): "true" | "false"

Responses:

- `200`: Successful response
- `400`: Malformed request
- `401`: Authentication required
- `403`: Workspace access required
- `404`: Resource not found
- `409`: Conflict
- `422`: Validation failed
- `500`: Internal error

With curl:

```bash
curl --request GET \
  --url "https://fairhour.example/api/v1/time-entries?limit=50" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/time-entries?limit=50`, {
  method: "GET",
  headers: {
    authorization: `Bearer ${token}`,
  },
});
if (!response.ok) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
const result = (await response.json()) as unknown;
console.log(result);
```

## Create a time entry

`POST /api/v1/time-entries`

Request body (`application/json`):

- `projectId` (required): string (uuid) | null
- `taskId` (required): string (uuid) | null
- `description` (required): string
- `startedAt` (required): string (date-time)
- `endedAt` (required): string (date-time) | null
- `durationSeconds` (optional): string
- `billable` (required): boolean
- `source` (optional): "web" | "desktop" | "api" | "import"

Example `time-entry.json`:

```json
{
  "projectId": "11111111-1111-4111-8111-111111111111",
  "taskId": "11111111-1111-4111-8111-111111111111",
  "description": "Design work",
  "startedAt": "2026-01-15T09:00:00Z",
  "endedAt": "2026-01-15T10:00:00Z",
  "durationSeconds": "3600",
  "billable": false,
  "source": "api"
}
```

Responses:

- `201`: Created
- `400`: Malformed request
- `401`: Authentication required
- `403`: Workspace access required
- `404`: Resource not found
- `409`: Conflict
- `422`: Validation failed
- `500`: Internal error

With curl:

```bash
curl --request POST \
  --url "https://fairhour.example/api/v1/time-entries" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @time-entry.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  projectId: "11111111-1111-4111-8111-111111111111",
  taskId: "11111111-1111-4111-8111-111111111111",
  description: "Design work",
  startedAt: "2026-01-15T09:00:00Z",
  endedAt: "2026-01-15T10:00:00Z",
  durationSeconds: "3600",
  billable: false,
  source: "api",
};

const response = await fetch(`${baseUrl}/api/v1/time-entries`, {
  method: "POST",
  headers: {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  },
  body: JSON.stringify(body),
});
if (!response.ok) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
const result = (await response.json()) as unknown;
console.log(result);
```

## Get a time entry

`GET /api/v1/time-entries/{id}`

Parameters:

- `id` (path, required): string (uuid)

Responses:

- `200`: Successful response
- `400`: Malformed request
- `401`: Authentication required
- `403`: Workspace access required
- `404`: Resource not found
- `409`: Conflict
- `422`: Validation failed
- `500`: Internal error

With curl:

```bash
curl --request GET \
  --url "https://fairhour.example/api/v1/time-entries/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(
  `${baseUrl}/api/v1/time-entries/11111111-1111-4111-8111-111111111111`,
  {
    method: "GET",
    headers: {
      authorization: `Bearer ${token}`,
    },
  },
);
if (!response.ok) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
const result = (await response.json()) as unknown;
console.log(result);
```

## Update a time entry

`PATCH /api/v1/time-entries/{id}`

Parameters:

- `id` (path, required): string (uuid)

Request body (`application/json`):

- `projectId` (optional): string (uuid) | null
- `taskId` (optional): string (uuid) | null
- `description` (optional): string
- `startedAt` (optional): string (date-time)
- `endedAt` (optional): string (date-time) | null
- `durationSeconds` (optional): string
- `billable` (optional): boolean
- `source` (optional): "web" | "desktop" | "api" | "import"

Example `time-entry.json`:

```json
{
  "projectId": "11111111-1111-4111-8111-111111111111"
}
```

Responses:

- `200`: Successful response
- `400`: Malformed request
- `401`: Authentication required
- `403`: Workspace access required
- `404`: Resource not found
- `409`: Conflict
- `422`: Validation failed
- `500`: Internal error

With curl:

```bash
curl --request PATCH \
  --url "https://fairhour.example/api/v1/time-entries/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @time-entry.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  projectId: "11111111-1111-4111-8111-111111111111",
};

const response = await fetch(
  `${baseUrl}/api/v1/time-entries/11111111-1111-4111-8111-111111111111`,
  {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  },
);
if (!response.ok) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
const result = (await response.json()) as unknown;
console.log(result);
```

## Delete a time entry

`DELETE /api/v1/time-entries/{id}`

Parameters:

- `id` (path, required): string (uuid)

Responses:

- `204`: Deleted
- `400`: Malformed request
- `401`: Authentication required
- `403`: Workspace access required
- `404`: Resource not found
- `409`: Conflict
- `422`: Validation failed
- `500`: Internal error

With curl:

```bash
curl --request DELETE \
  --url "https://fairhour.example/api/v1/time-entries/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(
  `${baseUrl}/api/v1/time-entries/11111111-1111-4111-8111-111111111111`,
  {
    method: "DELETE",
    headers: {
      authorization: `Bearer ${token}`,
    },
  },
);
if (response.status !== 204) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
```
