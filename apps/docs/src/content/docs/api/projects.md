---
title: "Projects"
description: "Projects endpoints of the Fairhour public REST API."
sidebar:
  order: 5
---

<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->
<!-- openapi-sha256: 281899f319fcca4cbd146c2e1ff36589f4e3e97b69c9d0f4e0c1fea11776480f -->

The **Projects** endpoints of the public REST API. Paths are relative to
`https://fairhour.example/api/v1`. Most requests need a token: see
[Authentication](/fairhour/api/authentication/) for the header and the error responses.

## List projects

`GET /api/v1/projects`

Parameters:

- `limit` (query, optional): integer
- `cursor` (query, optional): string
- `includeArchived` (query, optional): "true" | "false"
- `query` (query, optional): string
- `clientId` (query, optional): string (uuid)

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
  --url "https://fairhour.example/api/v1/projects?limit=50" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/projects?limit=50`, {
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

## Create a project

`POST /api/v1/projects`

Request body (`application/json`):

- `clientId` (required): string (uuid)
- `name` (required): string
- `code` (required): string | null
- `description` (required): string | null
- `currency` (required): string
- `billingMode` (required): "hourly" | "fixed" | "day-rate"
- `fixedAmount` (required): object | null
- `hoursPerDay` (required): string | null
- `halfDayMaxHours` (required): string | null
- `roundingKind` (required): "none" | "step"
- `roundingMinutes` (required): 6 | 15 | 30 | null
- `roundingDirection` (required): "up" | "nearest" | "down" | null
- `roundingScope` (required): "entry" | "line"
- `isBillable` (required): boolean
- `color` (required): string | null
- `startsOn` (required): string (date) | null
- `endsOn` (required): string (date) | null

Example `project.json`:

```json
{
  "clientId": "11111111-1111-4111-8111-111111111111",
  "name": "Acme",
  "code": "string",
  "description": "Design work",
  "currency": "EUR",
  "billingMode": "hourly",
  "fixedAmount": {
    "amount": "100.00",
    "currency": "EUR"
  },
  "hoursPerDay": "8",
  "halfDayMaxHours": "4",
  "roundingKind": "none",
  "roundingMinutes": 6,
  "roundingDirection": "up",
  "roundingScope": "entry",
  "isBillable": false,
  "color": "string",
  "startsOn": "2026-01-15",
  "endsOn": "2026-01-15"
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
  --url "https://fairhour.example/api/v1/projects" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @project.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  clientId: "11111111-1111-4111-8111-111111111111",
  name: "Acme",
  code: "string",
  description: "Design work",
  currency: "EUR",
  billingMode: "hourly",
  fixedAmount: {
    amount: "100.00",
    currency: "EUR",
  },
  hoursPerDay: "8",
  halfDayMaxHours: "4",
  roundingKind: "none",
  roundingMinutes: 6,
  roundingDirection: "up",
  roundingScope: "entry",
  isBillable: false,
  color: "string",
  startsOn: "2026-01-15",
  endsOn: "2026-01-15",
};

const response = await fetch(`${baseUrl}/api/v1/projects`, {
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

## Get a project

`GET /api/v1/projects/{id}`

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
  --url "https://fairhour.example/api/v1/projects/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/projects/11111111-1111-4111-8111-111111111111`, {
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

## Update a project

`PATCH /api/v1/projects/{id}`

Parameters:

- `id` (path, required): string (uuid)

Request body (`application/json`):

- `clientId` (optional): string (uuid)
- `name` (optional): string
- `code` (optional): string | null
- `description` (optional): string | null
- `currency` (optional): string
- `billingMode` (optional): "hourly" | "fixed" | "day-rate"
- `fixedAmount` (optional): object | null
- `hoursPerDay` (optional): string | null
- `halfDayMaxHours` (optional): string | null
- `roundingKind` (optional): "none" | "step"
- `roundingMinutes` (optional): 6 | 15 | 30 | null
- `roundingDirection` (optional): "up" | "nearest" | "down" | null
- `roundingScope` (optional): "entry" | "line"
- `isBillable` (optional): boolean
- `color` (optional): string | null
- `startsOn` (optional): string (date) | null
- `endsOn` (optional): string (date) | null

Example `project.json`:

```json
{
  "name": "Acme"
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
  --url "https://fairhour.example/api/v1/projects/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @project.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  name: "Acme",
};

const response = await fetch(`${baseUrl}/api/v1/projects/11111111-1111-4111-8111-111111111111`, {
  method: "PATCH",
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

## Delete a project

`DELETE /api/v1/projects/{id}`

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
  --url "https://fairhour.example/api/v1/projects/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/projects/11111111-1111-4111-8111-111111111111`, {
  method: "DELETE",
  headers: {
    authorization: `Bearer ${token}`,
  },
});
if (response.status !== 204) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
```
