# V2-F01 U04 — A01 budget calculation and preview

Base 5b94d4f, preserve U01–U03 candidates. The existing migration runner and exact capability attestation only recognize migrations through 029, with fixed privilege/catalog expectations. Do not bypass or relax those guards. This unit implements current Monday–Sunday and calendar-month recorded spending, a deterministic budget comparison in one selected currency, and a mobile-first explicitly unsaved preview. No new schema or persistence yet. A01 remains partial until the household settings migration, versioned attestation, read/write policy and connected acceptance are completed.

Rules: explicit IANA timezone; current periods derived on server; Monday/week and month are independent overlapping periods, not additive. Compare only the selected currency; disclose missing prices and other currencies. Signed recorded remaining, not savings or guaranteed available money; allow zero budget, reject invalid amounts, exact integer cents. Read only physical shopping-list purchase movements under existing tenant RLS. No mutable reference prices. No external calls or dependency changes. One bounded query, fail closed above limit. No main/staging/production changes.

Next unit: persist optional weekly/monthly limits, currency and household timezone in a versioned 030 migration with owner/admin write and same-household read; preserve all existing 029 attestations and validate fresh install and upgrade paths on disposable PG16. No schema change will be applied outside the canonical reviewed migration flow.

## Evidence 2026-12-15
- Focused Vitest 33/33 passed (18 new period, budget, repository and route tests; 15 existing spend tests).
- TypeScript, ESLint, Next.js build, native quality gate TEST_PASS and git diff --check PASS.
- Actual UI: Compras → Lista detallada e historial → Presupuesto familiar (simulación). User-selected currency; two independent limit inputs; real registered-spend read endpoint; explicit unsaved state and incomplete spending disclosure.
- Connected PostgreSQL and browser validation remain pending. No migration applied, no persistent budget, no claim of complete A01.
- Original main, staging and production not modified.
