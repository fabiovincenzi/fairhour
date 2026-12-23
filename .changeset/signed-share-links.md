---
"@fairhour/db": minor
"@fairhour/api": minor
"@fairhour/web": minor
---

Add signed, expiring and revocable read-only report share links. Share links store only the SHA-256 hash of an HMAC-signed token, expose a `shareLinks` tRPC router to create, list, revoke and publicly resolve reports, and serve the read-only report at `/share/[token]`. Tampered, expired and revoked links are rejected, access updates `last_accessed_at` only for valid links, and the public view returns only the stored report filters and grouped report data.
