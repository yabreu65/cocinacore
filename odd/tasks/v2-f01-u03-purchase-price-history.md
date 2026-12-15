# V2-F01 U03 — Historical paid prices (A05)

Base main 5b94d4f; preserve U01/U02 candidates. Read up to 50 latest physical purchase movements for an exact normalized ingredient within the authenticated family. Show date, quantity and paid amount; compare rates per kg, litre or unit in the same currency and strictly earlier purchase date. Use existing exact cost math; unknown, zero denominator and incompatible units remain explicit. Do not infer package size, brands, stores, exchange rates or today's market price. Store comparisons deferred to receipt ingestion (B01/B02), since historic movement records lack retailer identity. No migrations, ACL changes, dependencies, AI, Docker builds or deployment. Scope: price-history calculation, repository, GET route, shopping history UI and focused tests; connected and browser acceptance pending.

## Evidence 2026-12-15
- Focused tests: 39/39 passed (17 new price-history tests plus 22 existing cost/purchase tests).
- TypeScript, ESLint, Next.js build, native quality gate TEST_PASS; diff whitespace check PASS.
- Existing connected shopping spec extended to check one movement, paid ARS 6500, ARS 216.67 per unit, and history unchanged after stock correction and removal of list rows. Spec lint/typecheck PASS; connected execution and visual acceptance remain pending.
- Actual UI: exact-name search and up to 50 historical observations; no chart or retailer ranking implemented. Explicit missing prices and unsupported package sizes.
- No new schema, dependencies, external AI calls, Docker builds or deployment. Candidate not committed, merged or pushed.

U05 follow-up: connected test discovered PostgreSQL timestamps are strings; corrected parser and added regression. Focused tests 18/18 and targeted connected retest 5/5 passed.
