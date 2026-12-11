# F05 — Local integral acceptance (2026-12-11)

Scope: F03 SMTP candidate based on main ef6705bbb045208c6c8455a8324744c882eec233; evaluated functional runtime commit 64e5a102771d37c6f26772312b9a524b8a4ff630, tree 037f433404373795e0d4646ee2dd95730b6dd45b. F04 credentials activated separately in the original local runtime; no credentials in Git. Only an opt-in browser test and this acceptance record are added to the candidate. No schema changes, push, merge, staging or production deployment.

## Evidence
- Vitest: 2703 passed, 131 conditional/opt-in skipped, zero failed. TypeScript and ESLint passed.
- Isolated production Webpack standalone build and fresh PostgreSQL provision/activation: migration ledger 001–029 verified; original restricted runtime, auth, owner metrics and global writer roles. Inventory constraint checks passed.
- Playwright Chromium: **115/115 passed**, 2.3 minutes. Full prior 114 cases plus SMTP/mobile recovery with an isolated Mailpit: synthetic account, actual SMTP delivery, captured link, new password, single-use rejection, old password denied, new password accepted, no horizontal overflow. Real PostgreSQL/Redis, synthetic provider/fixture responses for ordinary generation cases, no production writes. Tests include auth scopes, mobile/desktop, profile, inventory, recommendations, planner, recipe lifecycle, private PDFs and household isolation.
- OpenAI actual reporting module: all three official queries OK, cost 0.04416635 USD, configured budget 5 USD, remaining budget 4.95583365 USD before live generation tests; three generation model labels and one embedding model label returned. The default project may include other applications. Budget is not prepaid credit.
- OpenAI opt-in real generation: 3/3 passed, synthetic recipe 1141 tokens, 21-meal week 3201 tokens, tutor 653 tokens, total 4995. Tutor made no session mutation. No additional paid retries.
- Disposable PostgreSQL, Redis, Mailpit and E2E build cleaned up; main original, local port 3000 and staging port 4300 unchanged and healthy. No Docker images built.
- Evidence directory (private machine): ~/.local/share/cocinacore/f05-acceptance-20261211/ (unit.json, typecheck.log, lint.log, e2e.log, openai-report.json, openai-live.log, candidate.txt).

## Remaining delivery checks
- F06: approve exact local candidate, publish PR and run CI, including the opt-in Mailpit browser test using a disposable capture instance. Test presently skips unless COCINACORE_E2E_MAILPIT=1; enable this explicitly in CI rather than misrepresent skipped as passed.
- F04 visual confirmation of actual owner dashboard in user's session; browser suite tested authorization and unconfigured report state; real report verified separately.
- F07 staging release/capture integration; production F09 outbound port 25/PTR and delivery unresolved. Do not claim real external email delivery.

## Repeat SMTP browser acceptance
Run existing isolated E2E provisioning harness with the fresh test database and Redis (never real local or staging data); use Mailpit pinned digest in docs/ops/smtp-password-reset.md, synthetic-only SMTP on loopback ports 1026/8026, APP_PUBLIC_URL=http://127.0.0.1:4320, SMTP_SECURITY=mailpit, SMTP_HOST=127.0.0.1, SMTP_PORT=1026, EMAIL_FROM=no-reply@example.test, COCINACORE_E2E_MAILPIT=1 and PASSWORD_RESET_TTL_MINUTES=15. Use the exact isolated Playwright app target and cleanup after execution. The test does not require any OpenAI credential.
