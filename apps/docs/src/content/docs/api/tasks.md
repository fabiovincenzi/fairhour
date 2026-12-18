---
title: "Tasks"
description: "Tasks endpoints of the Fairhour public REST API."
sidebar:
  order: 6
---

<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->
<!-- openapi-sha256: 281899f319fcca4cbd146c2e1ff36589f4e3e97b69c9d0f4e0c1fea11776480f -->

The **Tasks** endpoints of the public REST API. Paths are relative to
`https://fairhour.example/api/v1`. Most requests need a token: see
[Authentication](/fairhour/api/authentication/) for the header and the error responses.

## List tasks

`GET /api/v1/tasks`

Parameters:

- `limit` (query, optional): integer
- `cursor` (query, optional): string
- `includeArchived` (query, optional): "true" | "false"
- `query` (query, optional): string
- `projectId` (query, optional): string (uuid)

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
  --url "https://fairhour.example/api/v1/tasks?limit=50" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/tasks?limit=50`, {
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

## Create a task

`POST /api/v1/tasks`

Request body (`application/json`):

- `projectId` (required): string (uuid)
- `name` (required): string
- `description` (required): string | null
- `estimateSeconds` (required): string | null
- `isBillable` (required): boolean
- `position` (required): integer

Example `task.json`:

```json
{
  "projectId": "11111111-1111-4111-8111-111111111111",
  "name": "Acme",
  "description": "Design work",
  "estimateSeconds": "3600",
  "isBillable": false,
  "position": 0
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
  --url "https://fairhour.example/api/v1/tasks" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @task.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  projectId: "11111111-1111-4111-8111-111111111111",
  name: "Acme",
  description: "Design work",
  estimateSeconds: "3600",
  isBillable: false,
  position: 0,
};

const response = await fetch(`${baseUrl}/api/v1/tasks`, {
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

## Get a task

`GET /api/v1/tasks/{id}`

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
  --url "https://fairhour.example/api/v1/tasks/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/tasks/11111111-1111-4111-8111-111111111111`, {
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

## Update a task

`PATCH /api/v1/tasks/{id}`

Parameters:

- `id` (path, required): string (uuid)

Request body (`application/json`):

- `projectId` (optional): string (uuid)
- `name` (optional): string
- `description` (optional): string | null
- `estimateSeconds` (optional): string | null
- `isBillable` (optional): boolean
- `position` (optional): integer

Example `task.json`:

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
  --url "https://fairhour.example/api/v1/tasks/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @task.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  name: "Acme",
};

const response = await fetch(`${baseUrl}/api/v1/tasks/11111111-1111-4111-8111-111111111111`, {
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

## Delete a task

`DELETE /api/v1/tasks/{id}`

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
  --url "https://fairhour.example/api/v1/tasks/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/tasks/11111111-1111-4111-8111-111111111111`, {
  method: "DELETE",
  headers: {
    authorization: `Bearer ${token}`,
  },
});
if (response.status !== 204) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
```
