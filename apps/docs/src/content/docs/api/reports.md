---
title: "Reports"
description: "Reports endpoints of the Fairhour public REST API."
sidebar:
  order: 8
---

<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->
<!-- openapi-sha256: 281899f319fcca4cbd146c2e1ff36589f4e3e97b69c9d0f4e0c1fea11776480f -->

The **Reports** endpoints of the public REST API. Paths are relative to
`https://fairhour.example/api/v1`. Most requests need a token: see
[Authentication](/fairhour/api/authentication/) for the header and the error responses.

## Group tracked time into a report

`POST /api/v1/reports/time`

Request body (`application/json`):

- `timeZone` (required): string
- `period` (required): "day" | "week" | "month"
- `now` (optional): string (date-time)
- `splitAtMidnight` (optional): boolean
- `entries` (required): object[]

Example `report.json`:

```json
{
  "timeZone": "Europe/Rome",
  "period": "day",
  "now": "2026-01-15T09:00:00Z",
  "splitAtMidnight": false,
  "entries": [
    {
      "start": "2026-01-15T09:00:00Z",
      "end": "2026-01-15T10:00:00Z"
    }
  ]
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
curl --request POST \
  --url "https://fairhour.example/api/v1/reports/time" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @report.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  timeZone: "Europe/Rome",
  period: "day",
  now: "2026-01-15T09:00:00Z",
  splitAtMidnight: false,
  entries: [
    {
      start: "2026-01-15T09:00:00Z",
      end: "2026-01-15T10:00:00Z",
    },
  ],
};

const response = await fetch(`${baseUrl}/api/v1/reports/time`, {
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
