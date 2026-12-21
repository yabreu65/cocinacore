# Owner customer indicators
Base: 14399da5f0b3f2aa46d35997485bfba8b0619068.
Scope: exact customer household/user counts vs platform administrators; correct AI provider explanatory labels. Preserve seven aggregate columns and independent metrics connection, no raw customer data, existing tenant data, RLS or public/runtime/auth access. Append-only migration; no historical migration modifications. Count users not belonging to platform_owners; count home-type tenants with at least one such user assigned to that tenant. Empty/internal admin-only homes excluded; shared home with client included; multiple clients counted once per household. Professional account counted as customer user, not household. Do not change authentication or billing. Test admin-only, shared and multi-household fixtures and prohibited direct reads, fail-closed drift, legacy compatibility, TS/lint/full tests/build, migration/provisioning contracts, exact CI and staging before production approval.

## Local gates (2026-12-21 ART)
- Existing 001-034 migration bytes preserved; 035 bootstrap transition is pinned and exact, only two extra technical column grants to NOLOGIN view owner. Runtime/auth/metrics login have no direct user or tenant access via this change.
- Source clone 034 → 035 using actual runner; complete verify via migration_admin; aggregate result 3 households / 3 users / 1 administrator; disposable clone removed.
- SQL rollback fixture: admin-only, shared/empty household, professional, unchanged other counts, ACL and fail-closed unexpected grant all PASS.
- Fresh canonical 001-035 bootstrap, reprovisioner and real restricted role regressions passed (63+2+1 tests; separate gated cases skipped); initial activation manifest rejected the new bootstrap lane, corrected exact allowlist and reran successfully.
- Vitest 3040 passed / 138 conditional skipped; TypeScript and ESLint passed; provisioner 28 node tests passed; release artifact and tamper checks, standalone image contract, bootstrap config and CI E2E migration contract passed.
- Local runtime Docker image production build passed. No production DB writes, no real OpenAI generation or real email.
- Staging before backup archive validated (678 entries). Staging pre-migration reference: 2 customer households, 2 customer users, 1 administrator.
