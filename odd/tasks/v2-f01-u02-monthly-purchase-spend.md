# V2-F01 U02 — Monthly registered purchases (A04 foundation)

Base main 5b94d4f; preserve U01 candidate changes. Read-only summary of physical shopping-list purchase movements for the authenticated household, irrespective of deletion of shopping-list source rows. Each movement counted once; prices decoded from immutable recorded notes, never current inventory price. Separate currencies and show unknown amounts. Month boundaries use explicit IANA time zone; no budget or savings claims. Bounded result (10000 movements; fail closed above). No new schema, permission, dependency, AI, Docker or deployment. Scope: purchase-spend domain, repository, GET endpoint and tests, isolated shopping-list summary component and one insertion in current page. Browser acceptance and connected RLS check required before delivery.

Evidence 2026-12-15: focused 28/28, TypeScript, ESLint, build and native quality gate PASS; connected/browser acceptance pending.
