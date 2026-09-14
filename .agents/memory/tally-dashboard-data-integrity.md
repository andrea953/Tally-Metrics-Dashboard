---
name: Tally dashboard data integrity
description: Rules for presenting weekly Tally reporting data without unsupported assumptions.
---

Only display metrics, planner names, and lead-level details that appear in an explicit weekly digest or can be verified from the connected source. Never fill missing history or follow-up details with representative records.

Longer reporting ranges may aggregate only verified weekly records. When the requested range exceeds available history, state the number of verified weeks instead of extrapolating.

**Why:** An early dashboard version used invented sample names and trends, which looked authoritative and caused confusion about the source.

**How to apply:** Label the exact reporting window and source, distinguish selected planner from Target_Planner and booking calendar, show a transparent unavailable state for omitted fields, and disclose limited history on longer ranges.