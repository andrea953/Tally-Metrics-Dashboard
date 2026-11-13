---
name: Tally calendar coverage
description: Calendar query limits and completeness requirements for Tally appointment totals.
---

Do not use unfiltered calendar scans to support appointment diagnostics. Search only the defined consultation title cues, serialize planner reads, and reject all calendar totals if any bounded search is truncated or fails.

**Why:** A live unfiltered calendar read exceeded the per-calendar event cap because of unrelated meetings, and parallel filtered reads triggered Google Calendar rate limiting. Serialized, bounded cue searches returned complete results.

**How to apply:** Keep each search within its page and event limits, wait for every planner and cue search before publishing aggregates, and surface unavailable rather than partial counts on any coverage failure. Search the verified introductory scheduler's description cue as well as consultation title cues: its branded title contains neither “consult” nor “consultation”. Do not change the approved booking definition based on diagnostic categories.
