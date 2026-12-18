---
title: "Clients"
description: "Clients endpoints of the Fairhour public REST API."
sidebar:
  order: 4
---

<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->
<!-- openapi-sha256: 281899f319fcca4cbd146c2e1ff36589f4e3e97b69c9d0f4e0c1fea11776480f -->

The **Clients** endpoints of the public REST API. Paths are relative to
`https://fairhour.example/api/v1`. Most requests need a token: see
[Authentication](/fairhour/api/authentication/) for the header and the error responses.

## List clients

`GET /api/v1/clients`

Parameters:

- `limit` (query, optional): integer
- `cursor` (query, optional): string
- `includeArchived` (query, optional): "true" | "false"
- `query` (query, optional): string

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
  --url "https://fairhour.example/api/v1/clients?limit=50" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/clients?limit=50`, {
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

## Create a client

`POST /api/v1/clients`

Request body (`application/json`):

- `name` (required): string
- `legalName` (required): string | null
- `kind` (required): "business" | "individual" | "public-administration"
- `country` (required): string
- `vatId` (required): string | null
- `taxCode` (required): string | null
- `email` (required): string | null
- `phone` (required): string | null
- `addressLine1` (required): string | null
- `addressLine2` (required): string | null
- `postalCode` (required): string | null
- `city` (required): string | null
- `province` (required): string | null
- `pec` (required): string | null
- `sdiCode` (required): string | null
- `isWithholdingAgent` (required): boolean
- `currency` (required): string
- `billingMode` (required): "hourly" | "fixed" | "day-rate"
- `fixedAmount` (required): object | null
- `hoursPerDay` (required): string | null
- `halfDayMaxHours` (required): string | null
- `roundingKind` (required): "none" | "step"
- `roundingMinutes` (required): 6 | 15 | 30 | null
- `roundingDirection` (required): "up" | "nearest" | "down" | null
- `roundingScope` (required): "entry" | "line"
- `paymentTermsDays` (required): integer
- `notes` (required): string | null

Example `client.json`:

```json
{
  "name": "Acme",
  "legalName": "Acme S.r.l.",
  "kind": "business",
  "country": "IT",
  "vatId": "01234567890",
  "taxCode": "RSSMRA80A01H501U",
  "email": "billing@acme.example",
  "phone": "+39 06 1234567",
  "addressLine1": "Via Roma 1",
  "addressLine2": "string",
  "postalCode": "00100",
  "city": "Rome",
  "province": "RM",
  "pec": "acme@pec.example",
  "sdiCode": "0000000",
  "isWithholdingAgent": false,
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
  "paymentTermsDays": 0,
  "notes": "string"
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
  --url "https://fairhour.example/api/v1/clients" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @client.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  name: "Acme",
  legalName: "Acme S.r.l.",
  kind: "business",
  country: "IT",
  vatId: "01234567890",
  taxCode: "RSSMRA80A01H501U",
  email: "billing@acme.example",
  phone: "+39 06 1234567",
  addressLine1: "Via Roma 1",
  addressLine2: "string",
  postalCode: "00100",
  city: "Rome",
  province: "RM",
  pec: "acme@pec.example",
  sdiCode: "0000000",
  isWithholdingAgent: false,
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
  paymentTermsDays: 0,
  notes: "string",
};

const response = await fetch(`${baseUrl}/api/v1/clients`, {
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

## Get a client

`GET /api/v1/clients/{id}`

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
  --url "https://fairhour.example/api/v1/clients/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/clients/11111111-1111-4111-8111-111111111111`, {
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

## Update a client

`PATCH /api/v1/clients/{id}`

Parameters:

- `id` (path, required): string (uuid)

Request body (`application/json`):

- `name` (optional): string
- `legalName` (optional): string | null
- `kind` (optional): "business" | "individual" | "public-administration"
- `country` (optional): string
- `vatId` (optional): string | null
- `taxCode` (optional): string | null
- `email` (optional): string | null
- `phone` (optional): string | null
- `addressLine1` (optional): string | null
- `addressLine2` (optional): string | null
- `postalCode` (optional): string | null
- `city` (optional): string | null
- `province` (optional): string | null
- `pec` (optional): string | null
- `sdiCode` (optional): string | null
- `isWithholdingAgent` (optional): boolean
- `currency` (optional): string
- `billingMode` (optional): "hourly" | "fixed" | "day-rate"
- `fixedAmount` (optional): object | null
- `hoursPerDay` (optional): string | null
- `halfDayMaxHours` (optional): string | null
- `roundingKind` (optional): "none" | "step"
- `roundingMinutes` (optional): 6 | 15 | 30 | null
- `roundingDirection` (optional): "up" | "nearest" | "down" | null
- `roundingScope` (optional): "entry" | "line"
- `paymentTermsDays` (optional): integer
- `notes` (optional): string | null

Example `client.json`:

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
  --url "https://fairhour.example/api/v1/clients/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @client.json
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const body = {
  name: "Acme",
};

const response = await fetch(`${baseUrl}/api/v1/clients/11111111-1111-4111-8111-111111111111`, {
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

## Delete a client

`DELETE /api/v1/clients/{id}`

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
  --url "https://fairhour.example/api/v1/clients/11111111-1111-4111-8111-111111111111" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

With TypeScript:

```ts
const token = process.env.FAIRHOUR_TOKEN;
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/clients/11111111-1111-4111-8111-111111111111`, {
  method: "DELETE",
  headers: {
    authorization: `Bearer ${token}`,
  },
});
if (response.status !== 204) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
```
