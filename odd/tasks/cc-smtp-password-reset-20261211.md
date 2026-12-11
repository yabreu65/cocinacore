# F03 — SMTP password recovery

Base: ef6705bbb045208c6c8455a8324744c882eec233.
Owner scope: provider-independent SMTP; Mailpit in development/staging; Postfix in Truobox after separate infrastructure approval.
Allowed: transactional email adapter/configuration, reset request wiring, 15-minute default, environment examples/legacy email-only contracts, isolated Mailpit overlay and tests, operational documentation.
Excluded: database migrations, real account password changes during tests, actual internet mail, deployment to staging/production, unrelated security/UX changes, implicit push/merge.
Acceptance: missing/invalid SMTP config fails closed without exposing account existence; production transport requires authenticated TLS certificate (STARTTLS or implicit TLS); Mailpit plaintext restricted to loopback test origins and local SMTP host without auth; hashed one-time token/session invalidation retained; SMTP capture real test with synthetic recipient; focused/full tests, lint, TS, build and native gate.

## Local validation — 2026-12-11
- TypeScript, ESLint, Next.js production build: PASS. Full unit suite 2703 passed, 131 opt-in/conditional tests skipped, zero failures.
- SMTP/password-reset focused suite: 49 passed. Legacy static deploy/compose contracts: 3 PASS.
- Real Mailpit transport smoke: PASS; reset request received at synthetic .test address, generic unknown-account response, no email for nonexistent account, stored token hash matches received link.
- Real PostgreSQL + Mailpit recovery: PASS. Created disposable PostgreSQL using a schema-only dump of the current 29-migration local database and role definitions without passwords; no user data copied. Registered synthetic user, logged in, received actual SMTP email, redeemed captured link, verified old session revoked, old password rejected, new password accepted and token reuse rejected. Rate limiter mocked in this isolated DB integration, separately covered by route unit tests. Temporary containers removed.
- Main local, GitHub and active Docker local remain ef6705b; staging remains baf3461, both healthy. No Docker images built and no deployment.
- Truobox read-only preflight: direct TCP/25 connection attempts to two Google MX IPv4 targets timed out; provider policy and configurable PTR not confirmed. Do not install/activate Postfix until verified. No production mutation or internet email sent.
- Remaining: F05 browser/mobile acceptance; F06 CI; F07 staging activation and private Mailpit; F09 production SMTP delivery/DNS/TLS. F03 source candidate remains local until approved integration.
- Evidence (private machine, no credentials committed): ~/.local/share/cocinacore/f03-smtp-20261211/{typecheck,lint,unit,build,real-db}.log.
