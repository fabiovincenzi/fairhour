---
"@fairhour/api": minor
"@fairhour/db": minor
---

Add account-wide GDPR tools: a versioned JSON export of the user's profile, workspaces and records (`gdpr.exportData`) and an explicit-confirmation account deletion (`gdpr.deleteAccount`) that anonymizes personal data while retaining the invoices tax law requires. The `@fairhour/db` package gains the `GdprDataStore` repository and a migration that anonymizes the actor in the append-only audit log instead of deleting rows. The retention policy is documented in the user guide.
