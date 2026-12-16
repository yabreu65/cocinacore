# V2-F04 — B07 Offline shopping
B03 accepted by owner after real recognition and pantry confirmation. B07 candidate on isolated branch feat/cc-offline-shopping. Existing shopping list, receipt scanner, and budget records remain authoritative online.

## Design
- Explicit opt-in on a trusted device; public static PWA shell cached only after preparation, four public assets, no authenticated pages/API responses cached.
- IndexedDB holds one account-bound snapshot, only pending products, exact source rows, compatible saved price estimates, selection drafts and explicitly reviewed purchase queue. No session token, personal profile or inventory export. Offline viewing valid for 24 hours. Clear local data on successful login/signup/logout; warn before logout with outstanding drafts/queue; explicit local deletion. Offline access cannot validate server-side session revocation and local browser storage can be cleared/evicted.
- Preserve drafts across reloads. No inventory/spend writes until review and connectivity. Sync on reopening or connectivity recovery while shopping screen is running; no background sync while app is closed.
- Use existing atomic shopping purchase transaction, current authenticated scope and exact original group rows. If response was lost, recognize only a matching complete already-registered group linked to a single persisted movement, identical quantity/unit and price. Changed/deleted/ambiguous rows require online review; never force retry or overwrite.
- No migration or extra package. Date of record is synchronization date, consistent with existing purchase path; clearly disclosed. Offline changes to actual quantity and total price only, not list composition. Unsupported ambiguous units require online resolution. Max 500 source rows, 100 selected products per review.
- Mobile-first and native HTML/CSS shell; no authenticated Next.js bundle or HTML cached. Requires HTTPS or localhost and supported service worker/IndexedDB. No claim of physical iPhone/Android validation until observed.

## Acceptance
42 targeted unit and regression tests passed; TypeScript and ESLint passed. Connected acceptance includes opt-in, exact public cache contents, offline navigation/reload, persisted edits and queue, one actual inventory purchase after reconnect, logout purge, replay and cross-account rejection. Pending full execution and visual review. Main/Docker original/production untouched.

## Final connected validation
First run: 15/16; offline reload reused the authenticated Next page. Corrected by canonical navigation to the public offline shell. Final run: 16/16 PASS (Chromium, isolated database, offline network emulation, reload, automatic reconnection sync, real purchase verification, logout purge, scope rejection and exact replay). Logs: /tmp/cc-offline-shopping.Xq6t6VoH/run.log. Mobile screenshots: v2-offline-shopping-preview-20261215/screenshots. Physical iOS/Android test and owner visual approval pending.

Owner visual approval: B07 approved and authorized for main, GitHub and original local Docker after successful CI. No database migration. Physical mobile validation remains pending.
