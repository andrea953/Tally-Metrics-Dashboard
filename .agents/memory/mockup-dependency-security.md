---
name: Mockup dependency security
description: Why mockup discovery avoids fast-glob and its braces dependency chain.
---

Prefer Node's native file discovery rather than reintroducing fast-glob for mockup discovery.

**Why:** The requested braces security finding had no patched release available on 2026-11-07; the latest fast-glob and micromatch still depended on that release. Removing that dependency chain avoided retaining a known vulnerable package.

**How to apply:** When changing mockup discovery, preserve hidden/private file exclusions. Reassess upstream security status before adding a third-party glob implementation.
