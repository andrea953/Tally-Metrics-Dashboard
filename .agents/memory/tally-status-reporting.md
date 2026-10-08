---
name: Tally status reporting
description: Interpretation of dated completed and partial Tally API records versus historical digest snapshots.
---

Treat live Tally partial/completed counts as current statuses of dated submission records, not frozen historical funnel outcomes or counts of unique people.

**Why:** Tally can retain separate incomplete and completed submissions near the same time. Shared emails or proximity do not establish that one record replaced another; status can also change after an earlier digest was produced.

**How to apply:** Deduplicate on source submission ID only. Disclose the source check time and submission-date basis. Keep historical digest figures separately dated rather than expecting live counts to reproduce a prior snapshot.
