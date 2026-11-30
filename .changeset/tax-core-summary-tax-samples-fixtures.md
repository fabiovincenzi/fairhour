---
"@fairhour/tax-core": minor
---

The conformance suite also runs the summary-row tax check on golden fixtures (`fixtures.golden`)
and sample inputs (`samples.compute`), so a pack that drops tax while its pinned totals still
match now fails.
