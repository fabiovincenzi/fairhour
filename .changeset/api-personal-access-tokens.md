---
"@fairhour/api": minor
"@fairhour/db": minor
"@fairhour/web": minor
---

Add personal access tokens: users create scoped tokens (read, write) with an optional expiry, see the secret once, and revoke them later. Only a SHA-256 hash and a display prefix are stored, authentication records the last-used time, and tokens stay personal to their creator and workspace. The API-token settings page lists and manages the tokens.
