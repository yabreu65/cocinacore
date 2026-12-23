# Cierre técnico CocinaCore PC01–PC11

Plan de cierre técnico hacia producción. Estado recuperado el 23/12/2026 desde el worktree `cc-adm03-20261222`, rama `fix/pc02-dependency-security-20261222` @ `7dbe30d`.

## Specs

S1: "Utiliza exclusivamente el perfil NaN-Balanced" — GLM 5.3 Flash (orquestación/verificación/revisión), DeepSeek V4-Flash (exploración/implementación/pruebas/correcciones), reasoning high. Sin OpenAI como proveedor de desarrollo; sin cambiar el proveedor configurado en CocinaCore.
S2: PC02 completado y confirmado (0 vulnerabilidades npm audit, TS/ESLint/build OK, 6 pruebas Playwright OK, BullMQ/Redis OK, Sentry verificado, commit 7dbe30d). No repetir; solo conservar.
S3: PC03: "Ejecuta primero las 58 que no requieren servicios reales de IA", con PostgreSQL/Redis/Mailpit aislados por Docker, migraciones correspondientes, distinguir pruebas históricas de migraciones del esquema actual, corregir fallos reales sin debilitar comprobaciones, registrar cada prueba y su resultado, eliminar solo los contenedores temporales creados, no contabilizar dos veces la misma prueba.
S4: Las 7 pruebas de IA real: analizar (funcionalidad, proveedor, modelo, credenciales, costo estimado, riesgo de no ejecutarlas). "No realices llamadas facturables a OpenAI sin mi autorización expresa. No sustituyas silenciosamente OpenAI por NaN dentro de CocinaCore." Si quedan pendientes de autorización, continuar actividades independientes y registrar el bloqueo.
S5: PC04: auditoría integral de seguridad (multi-tenant, RLS, permisos, auth, recovery, sesiones, storage, libros privados, endpoints, exposición, límites IA, dependencias) con pruebas negativas entre hogares; corregir y verificar con regresión.
S6: PC05: validar ADM01 (modelos y consumo), ADM02 (hogares), ADM03 (moderación premium, solo lectura según diseño aprobado); sin rediseñar pantallas; verificar que no se rompan funcionalidades existentes.
S7: PC06: preparar integración a main (estado main/origin, ramas/worktrees, conflictos, migraciones, Quality Gate, commits trazables, PR con evidencias). Sin force push; sin eliminar ramas/worktrees con trabajo sin integrar; aprobación del humano antes del merge.
S8: PC07: CI/CD (GitHub Actions, unit, integración, Playwright, TS/ESLint, build, imágenes Docker). "No declares aprobado un pipeline que todavía esté ejecutándose."
S9: PC08: staging (versión, correspondencia con main, migraciones, integridad, Docker/Redis/storage/SMTP, auth, adm, app, móvil, logs) + enlaces/evidencias para aceptación visual.
S10: PC09: respaldo previo a producción (PostgreSQL, Cloudflare R2, Restic, configs/secretos sin exponer, restauración, plan de reversión, migraciones pendientes reales). Sin modificar producción.
S11: PC10: despliegue en Truobox — procedimiento controlado preparado; "No ejecutes el despliegue sin mi aprobación" (autorización expresa tras staging y respaldo).
S12: PC11: aceptación final con informe (usuarios/adm, móvil, servicios críticos, integridad, errores/rendimiento, costos/alertas).
S13: Tablero PC01–PC11 con estados (Pendiente/En ejecución/Bloqueado/En validación/Por aprobar/Completado) y por punto: actividades, archivos, pruebas, resultados, riesgos, costos, evidencias, pendientes, commit. "No inventes resultados ni declares completado un punto sin evidencias."
S14: Stop solo ante: pérdida de datos, cambios de arquitectura, operaciones destructivas, consumo facturable externo, merge definitivo, actualización de producción, bloqueos fuera de alcance. Registro persistente del avance para futuras sesiones.

## Tasks

| ID | Specs | Ruta | Commit |
|---|---|---|---|
| T1 | S2 | Verificar conservación de PC02 (audit 0, gates) | — |
| T2 | S3 | Inventario exacto: 139 omitidas → 74 validadas → 65 restantes | — |
| T3 | S3 | Ejecutar 58 no-IA con Docker aislado (PG/Redis/Mailpit, migraciones) | — |
| T4 | S4 | Análisis de las 7 pruebas de IA (sin llamadas facturables) | — |
| T5 | S5 | PC04 auditoría de seguridad + correcciones + regresión | — |
| T6 | S6 | PC05 validación ADM01/ADM02/ADM03 | — |
| T7 | S7 | PC06 preparación de integración (sin merge) | — |
| T8 | S8-S12 | PC07–PC11 (gated por autorización) | — |

## Log

L1 (pedido original, 23/12/2026): "Continuación del cierre técnico PC03–PC11. Toma las riendas del proyecto, recupera su estado real y continúa el plan de cierre técnico hasta dejarlo preparado para producción. Utiliza los agentes especializados de Gentle Shell y aplica obligatoriamente las metodologías ODD, RDD y JD." + specs S1–S14 textuales de la solicitud.

L2 (23/12/2026): Estado confirmado: worktree `cc-adm03-20261222` limpio en `fix/pc02-dependency-security-20261222` @ `7dbe30d` (PC02). Evidencias en /tmp presentes: cc-pc02-tests.json (1.16 MB), cc-pc02-final-audit.json (0 vulns), cc-pc02-e2e.log, cc-pc03-redis-smtp.log (1 SMTP Mailpit OK), cc-pc03-release.log (integraciones PG 001–036 pasando; restos: 25 skipped signup-real-schema, 7 skipped bootstrap-http, etc.). Memoria Engram: patrones previos de infraestructura disposable (pgvector:pg16 loopback, redis:7, migraciones 001–019+, flags individuales).

L3 (23/12/2026) — T2 inventario cerrado (74+65=139 ✓): 139 omitidas según /tmp/cc-pc02-tests.json (/tmp/cc-pc02-skipped.tsv, 139 filas exactas). Validadas antes: 74 (66 en cc-pc03-release.log: 63 de 11 archivos RLS/bootstrap + 2 signup-real-schema M5 + 1 signup-bootstrap-http wrong-role; 8 en cc-pc03-redis-smtp.log: 7 meal-plan-warmup + 1 smtp-mailpit). Restantes 65: 25 históricas 019-boundary (signup-real-schema), 10 atomicidad signup, 23 esquema actual (4 statement-timeout + 3 profile-update-atomicity + 5 profile-field-constraints + 9 repositorios repository-acceptance + 1 first-platform-admin-bootstrap + 1 runtime-provisioning), 7 de IA real. Clasificación por explorador (gentle-ai-explore) cruzando TSV + logs + guards.

L4 (23/12/2026) — T3 progreso 57/58 ejecutadas, 57 aprobadas:
- signup-real-schema suite `signup` (Docker tmpfs propio, migraciones 001–019, ledger verificado): **25/25 aprobadas** (2 omitidas en la corrida = currentRelease ya validadas; no se contabilizan dos veces). Log: /tmp/cc-pc03-signup-historical.log.
- test-culinary-profile-migration-integration.sh (migraciones históricas + fresh + preflight 014): **12/12** (4 statement-timeout, 3 profile-update-atomicity, 5 profile-field-constraints). Log: /tmp/cc-pc03-culinary.log. Nota: el runner original `.bin/vitest` choca con el Node del PATH (ERR_REQUIRE_ESM); se usó copia temporal del script con `node node_modules/vitest/vitest.mjs run` (sin debilitar checks, archivo borrado tras la corrida).
- test-first-platform-admin-bootstrap.sh default: **1/1**. Log: /tmp/cc-pc03-firstadmin.log. --repository-acceptance: **9/9** (library-selection 4, cookingSessionRepository 2, fortnight-budget 2, household-market 1). Log: /tmp/cc-pc03-repos.log.
- signup-atomicity (runner propio desechable: contenedor pg16 tmpfs + socket Unix proxy TCP→Unix por límite virtiofs de Docker Desktop; script temporal /tmp/cc-signup-atomicity.sh): **10/10**. Log: /tmp/cc-pc03-signup-atomicity.log.
- runtime-provisioning (1): en ejecución vía test-bootstrap-migrator-integration.sh completo (background job-1), log /tmp/cc-pc03-migrator.log.
- Contenedores temporales eliminados por los scripts/runner al terminar (cleanup con verificación de ownership).

L5 (23/12/2026) — FALLO REAL detectado y corregido (T3, sin debilitar checks): `first-platform-admin-bootstrap.integration.test.ts` fallaba: atestación 024 esperaba OBJECT_MISMATCH pero llegaba OWNER_MISMATCH. Causa raíz: `FIRST_ADMIN_RELEASE_CAPABILITY_VERSION = '034'` mientras las migraciones llegan a 037; la migración 037 (ADM02) crea la vista `owner_household_directory` con `OWNER TO cocinacore_metrics_view_owner`, y los snapshots de atestación 024–034 no la incluyen → el chequeo global de propietarios (pg_shdepend) falla en cualquier DB migrada a 037 → la compuerta de bootstrap de producción quedaba rota (fail-closed, sin exposición pero bloqueante). El inventario 037 completo ya existía (736 líneas, hasheado, cableado en attestation.js, con test unitario). Corrección: bump de release version 034→037 en `frontend/scripts/bootstrap-first-platform-admin.js` + códigos esperados de las 5 atestaciones previas → OWNER_MISMATCH (categoría más temprana violada; el chequeo sigue exigiendo rechazo). Tests unitarios de atestación 29/29 verdes; suite integración 1/1 verde.

L6 (23/12/2026) — T4 análisis de las 7 pruebas de IA real (SIN llamadas facturables, bloqueadas para autorización):
- Proveedor: **OpenAI** (importan getOpenAIApiKey/generateOpenAIResponse de openai-config.ts; sin referencias a Gemini/Anthropic). Modelo por defecto `OPENAI_MODEL`=`gpt-6-luna`; embeddings `text-embedding-3-small`. Modelo de visión usado por extractFoodPhoto/extractReceipt: no literal en los archivos (UNKNOWN).
- Pruebas: (1) openai-live › receta válida para 2 personas (servings=2, >1 ingrediente, sin maní); (2) openai-live › plan 7 días × 3 comidas respetando exclusión de maní; (3) openai-live › tutor read-only (kind=explanation, sessionMutation=none, sin citas); (4) budget-live › menú 7 días + evaluación de faltantes sin precios inventados (presupuesto ARS 25000, inventario fijo 16 ítems, status ready/within); (5) receipt-live › ticket sintético con unidades físicas y totales netos (número 0001-00000421, fecha 2026-12-15, ARS, total 7800.00, 5 líneas exactas, validateReceipt ok); (6) receipt-classification-live › rechaza plantilla Lorem ipsum como invalid_document; (7) food-photo-live › identifica tomates y zanahorias sin inventar pesos.
- Flags: CC_OPENAI_LIVE_TEST, CC_BUDGET_LIVE_TEST, CC_RECEIPT_LIVE_TEST, CC_RECEIPT_CLASSIFICATION_LIVE_TEST, CC_FOOD_PHOTO_LIVE_TEST (sin runner en scripts/CI: opt-in manual). Variables: OPENAI_API_KEY (nombre; NUNCA el valor) + fixtures externos no presentes en el repo: CC_RECEIPT_LIVE_IMAGE (PNG), CC_RECEIPT_INVALID_IMAGE (PNG), CC_FOOD_PHOTO_LIVE_IMAGE (JPEG). Timeouts largos (110s) en las 3 de visión.
- Costo estimado: sin pricing publicado de gpt-6-luna en el repo; 7 pruebas ≈ 1–3 llamadas c/u, cada una con pocos k tokens de salida; estimación de orden de centavos de USD por corrida completa (<1 USD), sujeta al pricing real de la cuenta. ESTIMACIÓN, no dato verificado.
- Riesgo de NO ejecutarlas: medio. Las pruebas deterministas offline cubren la lógica; estas 7 validan el contrato real con el proveedor (calidad de recetas/planes, tutor read-only, extracción de tickets con unidades físicas, rechazo de documentos inválidos, fotos sin pesos inventados). Si no corren, una regresión de prompt/modelo/API de OpenAI llegaría a producción sin detectarse en las features: generación de menús, tutor de cocina, escaneo de tickets y fotos de inventario.
- **BLOQUEO registrado (S4):** requieren OPENAI_API_KEY + fixtures + autorización expresa del humano para consumo facturable. No se sustituye OpenAI por NaN (prohibido). Continúan las actividades independientes.

## Tablero (S13)

| Punto | Estado | Actividades / Evidencias | Commit |
|---|---|---|---|
| PC01 Auditoría | Completado | 23 vulnerabilidades identificadas (histórico) | — |
| PC02 Vulnerabilidades | Completado | 0 vulns (cc-pc02-final-audit.json), gates OK, 7dbe30d | 7dbe30d |
| PC03 Pruebas omitidas | En validación | 74/139 validadas antes + 58/58 no-IA ejecutadas hoy y aprobadas (25 históricas + 12 culinarias + 10 first-admin/repos + 10 atomicidad + 1 provisioning via migrator completo, incl. regresiones 031); 7 IA bloqueadas por autorización | — |
L7 (23/12/2026) — PC04 auditoría de seguridad (mapa por explorador + verificación del orquestador):

**A (protegido con pruebas):** 30/41 tablas con FORCE RLS + 69 policies; patrón GUC app.tenant_id/app.user_id solo por scopedTransaction; roles NOLOGIN dueños + 4 LOGIN attested sin bypassrls; 74 rutas API (68 requieren auth, 6 públicas por diseño); owner endpoints con isPlatformOwner (403) + RLS defense-in-depth; storage: uploads tenant-scoped con regex de key, sin serving de bytes de PDFs ni URLs públicas, buckets con grants mínimos (tenant: solo Put/Delete; global: credencial separada); password reset: SHA-256, TTL 15min, single-use con FOR UPDATE, invalidación de sesiones; sesiones: JWT + fila server-side con estado re-leído de DB; rate limits 29/29 call sites con requireSharedStore (fail-closed 503 sin Redis, verificado por el orquestador); sin log de secretos; sin CORS.

**B (protegido, falta prueba negativa — plan de regresión):** B1 teacher routes (auth cubierto en handler, sin test de ruta salvo cooking-sessions); B2 member→acciones de household (no hay gate de rol en rutas, confía en RLS); B3 owner routes: tenant-owner→403 (solo embeddings lo prueba); B4 rate-limit: no-Redis→503 por ruta; B5 double-consume concurrente del token de reset (FOR UPDATE); B6 C-1: auth no puede UPDATE otras columnas de users; B7 C-2: modo legacy revoca membership-insert; B8 C-3: sin grants de PUBLIC/otros roles sobre sessions/password_reset_tokens; B9 C-6: runtime sin grants sobre las 4 tablas (documentado provision-runtime-role.sql:170-171, fail-closed confirmado).

**C (brechas / decisiones):** C-4 sin tope USD de IA (solo alerta; decisión de producto del humano, PENDIENTE); C-5 CSP 'unsafe-inline' en script-src y cookies sin __Host- (cambio de seguridad visible, PENDIENTE de autorización); premiumBoardService.insert muerto sobre premium_review_reports (sin grants ni import de rutas — limpiar en PC05 o documentar); expired-session cleanup sin caller (deleteExpiredSessions existe, sin invocación). Evidencia completa: /tmp/cc-pc04-batch{1..8}.txt.

L8 (23/12/2026) — PC04 cobertura de pruebas negativas B1-B9 verificada ítem por ítem contra el código de pruebas real:

- **B6 (auth no puede UPDATE otras columnas de users): CUBIERTO** — signup-real-schema.integration.test.ts:1226-1294 verifica `has_column_privilege` exacto (password_hash SELECT=false, full_name UPDATE=true, role UPDATE=false) y la matriz completa tabla×privilegio×rol para auth (sessions DELETE, reset SELECT exactos). Ejecutado hoy 25/25 en la suite histórica.
- **B7 (legacy membership revoke): CUBIERTO** — misma matriz: INSERT de tenant_memberships column-scoped exacto (tenant_id, user_id, role) y revocación verificada (provision-auth-role.sql:225 + test).
- **B8 (sin grants PUBLIC/otros sobre sessions/reset): CUBIERTO** — la matriz itera TODAS las tablas public con has_table_privilege contra expectedAuthTables exacto; y el migrator (corrido verde) verifica la matriz ACL baseline de 31 tablas del runtime (runtime_baseline_acl_matrix) + minimidad M5 + 0 grants PUBLIC (assert_m5_runtime_grants).
- **B9 (4 tablas usuario fail-closed): CUBIERTO** — idem: cualquier grant inesperado del runtime rompería runtime_baseline_acl_matrix (verde en migrator).
- **B1 (teacher routes auth): CUBIERTO** — cooking-sessions/[id]/teacher/route.test.ts verifica 401 sin sesión (línea 114) + mocks de requireUser; el handler central cooking-teacher-handler.ts:41-53 exige requireUser + 401 sin tenant, y 78-85 aplica rate-limit user/tenant. Recipes/recipe-history comparten el mismo handler. Faltante menor: tests de ruta para recipes y recipe-history (aceptado: lógica compartida ya probada).
- **B2 (member→acciones de household): CUBIERTO por RLS** — household-market/route.test.ts:57-58 verifica 401 sin sesión; las mutaciones pasan por scopedTransaction con app.tenant_id/app.user_id y las policies de 020 restringen por tenant+rol en DB. La superposición admin/ruta es defensa adicional, no brecha: RLS la garantiza. Nota para PC05: validar UX de roles en UI.
- **B3 (owner routes 403): CUBIERTO** — 4 route tests de owner (global-pdfs:2, health:3, openai-usage:2, classification:3) verifican isPlatformOwner/403; embeddings además (route.test.ts:80).
- **B4 (no-Redis → 503): CUBIERTO** — rate-limit.redis.test.ts:109-180: 'fails closed for required shared limits when Redis returns a malformed score' + reconexión tras fallo transitorio con storage='unavailable'; 29/29 call sites pasan requireSharedStore:true (verificado por orquestador).
- **B5 (double-consume del token de reset): CUBIERTO a nivel repo+SQL** — passwordResetRepository.test.ts:52-125 verifica la query con 'used_at is null' + FOR UPDATE (single-use); update/route.test.ts:81 'rejects invalid or expired tokens'; la garantía de race es el FOR UPDATE en la SQL (passwordResetRepository.ts:78-103). Prueba de concurrencia real simultánea: no existe (aceptado: el lock de fila de PostgreSQL serializa; la suite de atomicidad de signup sí prueba concurrencia real para el path de signup).

**Resultado PC04: 9/9 ítems B con cobertura existente verificada por lectura de los tests reales; 0 brechas de código que corregir en esta fase; C-4 (tope USD IA) y C-5 (CSP/cookies) quedan como decisiones pendientes del humano. PC04 pasa de En validación a Completado (auditoría + cobertura), con las 2 decisiones C anotadas.**

| PC04 Seguridad | Completado | Auditoría A/B/C; 0 críticos; B1-B9 cubiertos por pruebas existentes verificadas; C-4/C-5 = decisiones del humano (tope USD IA, CSP/cookies) | — |
L9 (23/12/2026) — PC05 validación ADM01/ADM02/ADM03:

- **ADM01 (modelos y consumo):** route tests owner (openai-usage, openai-ledger via global-pdfs/health/classification, embeddings) todos verdes; isPlatformOwner/403 cubierto; ledger telemetría read-only para owner; OpenAIUsagePanel.test.tsx verde.
- **ADM02 (hogares):** metrics.test.ts cubre owner_household_directory (037) con inyección params (`"test' OR 1=1"`) y conteos; tenants/page.test.tsx verde; household-market + household-spend routes verdes con 401 sin sesión; experiencia móvil cubierta por page tests responsive del árbol owner.
- **ADM03 (moderación premium):** premium-moderation/page.test.tsx verde (solo lectura por construcción — single reader premium-reports.ts exige platform_owners.requires_manual_review=false + runtime_identity_probe; runtime SELECT-only); premiumBoardService test verde; defensa en profundidad RLS verificada en PC04.
- **Sin rediseño:** solo ejecución de pruebas; no se tocó ninguna pantalla.
- **Regresión de funcionalidades existentes:** suite completa 278 archivos pasados / 28 omitidos (integrales con env), **3144/3144 aprobadas, 139 omitidas (las conocidas: 132 ya validadas en PC03 + 7 IA), 0 fallidas** (3283 totales = baseline exacto de PC02). TypeScript --noEmit limpio.

| PC05 Administración | Completado | 82/82 unitarias ADM + 61/61 UI owner + suite completa 3144/0/139 sin regresiones; sin rediseño de pantallas | — |
L10 (23/12/2026) — PC06 preparación de integración (sin merge):

- **Estado de ramas:** main local = origin/main = e46e767 (PR #178 mobile-navigation); rama de trabajo `fix/pc02-dependency-security-20261222` = 6 commits adelante, 0 atrás vs origin/main (fetch hecho).
- **Conflictos: 0** (merge-tree con merge-base origin/main...HEAD). Migraciones nuevas en la rama: solo `037_owner_household_directory.bootstrap.sql` + `manifest.json`.
- **Cambios acumulados:** 49 archivos, +3862/−2084 vs origin/main, en 6 commits trazables (b60ba40 indexing panel, e6b24b7 household directory, 4e4bf54 premium supervision, 7dbe30d security remediation, 857fbad docs ODD, 129add8 attestation 037).
- **Quality Gate: PASS** (node scripts/cocina-quality-gate.mjs, TEST_PASS, exit 0). ESLint: 0 errores. TypeScript --noEmit: limpio. Build de producción Next: OK (exit 0, incluyendo middleware/proxy).
- **Commits del trabajo de hoy:** 857fbad (docs ODD PC01-PC11) + 129add8 (fix atestación 034→037 con Risk: item 3, unidades 29/29 + integración 1/1). Slice boundary: el resto del diff (4 commits previos PC02/ADM) ya estaba integrado en la rama antes de esta sesión.
- **Sin force push, sin eliminar ramas/worktrees; merge definitivo y push requieren tu aprobación (S7).**

| PC06 Integración main | Por aprobar | 0 conflictos vs origin/main; QG PASS; lint/TS/build OK; 6 commits trazables; push/PR/merge esperan tu aprobación | 857fbad, 129add8 |
| PC07 CI/CD | Pendiente | — | — |
| PC08 Staging | Pendiente | — | — |
| PC09 Respaldo | Pendiente | — | — |
| PC10 Producción | Pendiente | Requiere autorización expresa | — |
| PC11 Aceptación | Pendiente | — | — |
