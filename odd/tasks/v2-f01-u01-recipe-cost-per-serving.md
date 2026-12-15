# V2-F01 U01 — Cost per serving (A03)

- Base: 5b94d4ff648cd7b117c44f789b8ca7d092741c7f.
- Scope: saved recipe detail shows estimated total for selected servings and estimated cost per serving using the existing exact cost engine. No new endpoint, migration, AI call or dependencies.
- Paths: recipe-ui.ts, its tests, RecipeDetailClient.tsx, recipe-detail-mobile-ux.spec.ts, this record.
- Acceptance: valid servings scale total while unit serving cost stays stable; use the exact unrounded basis, not total divided after rounding. Unknown or partial prices remain explicit; invalid servings and unknown currency cannot appear as zero cost. Mobile layout remains readable and existing recipe workflow unchanged.
- Exclusions: budget persistence, purchase ledger, historic prices, menu optimization, production/staging, push and merge.
- Status: local candidate; deterministic gates PASS; browser acceptance pending.

## Evidence (2026-12-15)

- Focused Vitest: 35/35 passed (recipe UI and inventory costing).
- TypeScript, ESLint, Next.js production build, diff whitespace: PASS.
- Repository native quality gate: TEST_PASS.
- Initial typecheck failed because the copied dependency tree lacked the lockfile-pinned Nodemailer packages. Restored this worktree only with npm ci; subsequent checks passed without package/lockfile changes.
- Mobile browser test updated to exercise synthetic 4/8 servings, constant cost per serving, and invalid servings. Browser execution pending the canonical isolated E2E environment; no authenticated browser acceptance is claimed.
- No DB migrations, new dependencies, external AI calls for this feature, Docker builds, commits, push, merge, staging or production changes. Original main preserved.
- Next unit: confirm durable purchase/spend accounting and budget period rules before introducing any schema change.
