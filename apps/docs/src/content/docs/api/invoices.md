---
title: "Invoices"
description: "Invoices endpoints of the Fairhour public REST API."
sidebar:
  order: 9
---

<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->
<!-- openapi-sha256: 281899f319fcca4cbd146c2e1ff36589f4e3e97b69c9d0f4e0c1fea11776480f -->

The **Invoices** endpoints of the public REST API. Paths are relative to
`https://fairhour.example/api/v1`. Most requests need a token: see
[Authentication](/fairhour/api/authentication/) for the header and the error responses.

## Compute an invoice with an installed tax pack

`POST /api/v1/invoices/compute`

Request body (`application/json`):

- `packId` (required): string
- `config` (optional): object
- `input` (optional): object

Example `invoice.json`:

```json
{
  "packId": "it-forfettario",
  "config": {},
  "input": {
    "issueDate": "2026-01-15",
    "currency": "EUR",
    "client": {
      "country": "IT",
      "kind": "business",
      "isWithholdingAgent": false
    },
    "lines": [
      {
        "id": "11111111-1111-4111-8111-111111111111",
        "kind": "service",
        "description": "Design work",
        "quantity": "1.00",
        "unit": "hour",
        "unitPrice": "100.00"
      }
    ]
  }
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
  --url "https://fairhour.example/api/v1/invoices/compute" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @invoice.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  packId: "it-forfettario",
  config: {},
  input: {
    issueDate: "2026-01-15",
    currency: "EUR",
    client: {
      country: "IT",
      kind: "business",
      isWithholdingAgent: false,
    },
    lines: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        kind: "service",
        description: "Design work",
        quantity: "1.00",
        unit: "hour",
        unitPrice: "100.00",
      },
    ],
  },
};

const response = await fetch(`${baseUrl}/api/v1/invoices/compute`, {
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
