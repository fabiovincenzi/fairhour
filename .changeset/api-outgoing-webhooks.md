---
"@fairhour/api": minor
"@fairhour/db": minor
"@fairhour/web": minor
---

Add outgoing webhooks: workspace managers can register HTTPS endpoints for time-entry and invoice events, receive a one-time HMAC signing secret and inspect the delivery log. Deliveries carry a timestamped signature with replay protection, retry with exponential backoff, and refuse private network targets. The delivery secret is encrypted at rest.
