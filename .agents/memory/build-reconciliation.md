---
name: Build reconciliation after API contract merges
description: Regenerate API clients and shared declarations when merged schema changes leave stale frontend types.
---

After merging an API contract change, regenerate API clients and rebuild shared TypeScript declarations before checking or publishing the frontend.

**Why:** A merge supplied the matching API and frontend consumers, but the local shared declarations still described the older response. Frontend type checking incorrectly reported that the new matching fields did not exist.

**How to apply:** Run the API-spec package's code-generation command, which also rebuilds shared libraries. Do not remove valid new response fields merely to satisfy stale generated types.

Explicitly select dependency majors in the API generator when dependencies use pnpm catalog references.

**Why:** Automatic version detection can treat `catalog:` as missing and silently generate validators or query hooks for the wrong major.

**How to apply:** Keep the generator's Zod and React Query version settings aligned with the installed catalog majors whenever upgrading either dependency or the generator.

After an automatic merge restart, a failed managed workflow can still have an older service process occupying its port.

**Why:** A merge restart left both preview services listening while their replacement workflows failed with port-in-use errors.

**How to apply:** Verify the actual listening process before repeating restarts. Stop only the confirmed obsolete service processes, then restart the existing managed workflows; do not change ports or create duplicate workflows.
