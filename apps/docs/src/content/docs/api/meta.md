---
title: "Meta"
description: "Meta endpoints of the Fairhour public REST API."
sidebar:
  order: 10
---

<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->
<!-- openapi-sha256: 281899f319fcca4cbd146c2e1ff36589f4e3e97b69c9d0f4e0c1fea11776480f -->

The **Meta** endpoints of the public REST API. Paths are relative to
`https://fairhour.example/api/v1`. Most requests need a token: see
[Authentication](/fairhour/api/authentication/) for the header and the error responses.

## The OpenAPI 3.1 description of this API

`GET /api/v1/openapi.json`

Responses:

- `200`: The OpenAPI document

With curl:

```bash
curl --request GET \
  --url "https://fairhour.example/api/v1/openapi.json"
```

With TypeScript:

```ts
const baseUrl = "https://fairhour.example";

const response = await fetch(`${baseUrl}/api/v1/openapi.json`, {
  method: "GET",
});
if (!response.ok) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}
const result = (await response.json()) as unknown;
console.log(result);
```
