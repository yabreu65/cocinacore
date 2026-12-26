# PC11 login response diagnostics

## Work unit

- ID: PC11-DIAG-01
- Base commit: `66c45566d5bcee5a9d4a876e933a9821540cc0ed`
- Goal: identify the layer returning HTTP 403 to production acceptance without exposing credentials or response bodies.
- Scope:
  - `frontend/src/lib/production-e2e-auth.ts`
  - `frontend/src/lib/production-e2e-auth.test.ts`
  - this ODD record
- Change: on failed production login, report only HTTP status and allowlisted response headers (`server`, `content-type`, `x-request-id`, `cf-ray`). Header values are stripped of control characters and capped at 100 characters.
- Acceptance:
  - focused unit test verifies the reported diagnostics and verifies that unlisted headers such as `set-cookie` and `authorization` are not emitted;
  - PR CI and required repository checks pass;
  - the next authorized production acceptance run provides enough response metadata to identify whether the 403 is coming from the app or an upstream layer.
- Exclusions: no login payload/body logging, secret access, production configuration or allowlist changes, database writes, synthetic recipe writes, OpenAI calls, or deployment.
- Merge: requires owner approval after checks pass.
- State: candidate prepared; acceptance root cause and PC11 remain unresolved.
