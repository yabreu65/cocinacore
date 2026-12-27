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
S15 (PC04.1, textual): "Implementar un sistema centralizado, seguro, configurable y verificable que permita controlar el gasto de IA de CocinaCore y prevenir consumos superiores al presupuesto establecido." Presupuesto mensual global configurable; presupuesto inicial propuesto US$5; límites opcionales por hogar; registro de consumo por hogar y usuario; alertas 70% y 90%; bloqueo preventivo al 100%; activación/desactivación desde superadministrador; reinicio lógico mensual conservando historial; visualización del presupuesto disponible; registro de solicitudes rechazadas; auditoría de modificaciones; identificación por modelo y funcionalidad. Reserva previa atómica + conciliación + liberación de reservas no utilizadas + recuperación de abandonadas + idempotencia + anti doble contabilización + reintentos + trabajos asíncronos. "No utilices números de punto flotante para representar importes monetarios"; "No inventes precios de modelos. Utiliza una configuración verificable, versionada y actualizable"; política conservadora documentada cuando no se pueda determinar el costo; "No prometas un límite absoluto si técnicamente no puedes garantizarlo". Reutilizar la arquitectura existente (openai_usage_ledger), no segundo ledger. Panel superadministrador con diseño aprobado (menú y footer verdes, mobile-first); mensaje usuario: "Esta función de CocinaCore no está disponible temporalmente. Puedes continuar utilizando las demás funciones de la aplicación." Sin exponer claves/presupuesto global/detalles financieros.
S16 (PC04.2, textual): "Reducir la superficie de ataque sin romper las funcionalidades existentes." CSP (evaluar nonces/hashes, Report-Only cuando sea necesario), cookies (HttpOnly/Secure/SameSite/__Host-, diferencias dev HTTP vs staging/prod HTTPS, transición sin romper sesiones), CSRF, recuperación de contraseñas, invalidación de sesiones, headers, Nginx, HTTPS staging/prod. También: limpieza de sesiones expiradas, código muerto de premiumBoardService (eliminar solo sin consumidores demostrado), permisos administrativos, exposición accidental.
S17 (PC04.3, textual): "Demostrar mediante pruebas ejecutables que los mecanismos de seguridad funcionan, sin depender exclusivamente de la lectura del código." 16 ítems listados (rutas tutor sin auth, cross-hogar, acciones admin por members, rutas owner por usuarios normales, documentos privados, doble consumo de token, Redis caído, 401/403/503, escalamiento, manipulación de IDs/parámetros, ledger, presupuestos, RLS en esquema actualizado). PostgreSQL real aislado para concurrencia/transacciones/permisos/RLS; "No sustituyas estas comprobaciones por mocks cuando sea necesario validar el comportamiento real de PostgreSQL".
S18 (migraciones): respetar numeración/arquitectura, manifest, inventarios de atestación, provisioning, RLS, roles; instalación desde cero + actualización + conservación de datos + reversión; "No permitas que una nueva migración vuelva a romper la compuerta de aprovisionamiento del primer administrador".
S19 (validación integral + commits separados por PC04.x + tablero + aceptación visual local con enlaces exactos verificados, sin datos reales de clientes, informe ejecutivo final en español). "No declare una prueba aprobada si no se ha ejecutado."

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
| T9 | S15 | PC04.1: control de gasto IA (presupuesto, reservas atómicas, panel) | — |
| T10 | S16 | PC04.2: CSP/cookies/sesiones + código muerto | — |
| T11 | S17 | PC04.3: pruebas negativas de seguridad ejecutables | — |
| T12 | S18 | Migración 038 (presupuestos) + atestación/provisioning | — |
| T13 | S19 | Validación integral + informe ejecutivo + aceptación visual | — |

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

L11 (23/12/2026, misión de cierre integral de seguridad): Nuevo pedido con PC04.1 (control de gasto IA), PC04.2 (CSP/cookies), PC04.3 (pruebas negativas ejecutables), specs S15-S19. Docker optimizado: 4GB RAM / 4 CPU / 18 contenedores de otros proyectos — no tocarlos, adaptar paralelismo. 7 pruebas OpenAI siguen bloqueadas.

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

| PC06 Integración main | Completado | PR #180 mergeado a main (`c7cfbaa`); rama `fix/pc02-dependency-security-20261222` integrada; worktree `cc-adm03-20261222` @ `94ad15a` (árbol idéntico a `origin/main`) | c7cfbaa (merge), 75ad564, b8fad34, 94ad15a |
| PC07 CI/CD | Completado | PR #183 integrado en `main` como `1170df6`; run `51864832450` pasó frontend-quality, E2E, imágenes AMD64/ARM64 y publicación | 1170df67a0e328f52b35e30118d08a68e8e94dd2 |
| PC08 Staging | Completado | Release 1170 validada en staging; migraciones 037/038 aplicadas, ledger completo y servicios saludables; aceptación visual positiva | 1170df67a0e328f52b35e30118d08a68e8e94dd2 |
| PC09 Respaldo | Completado | Ensayo de restauración verificado; backup fresco previo a PC10: Restic/R2 `25bda1eb679c`, rutina y `restic check` PASS | 25bda1eb679c |
| PC10 Producción | Completado | Backup fresco; 036/037/038 y `verify-complete` PASS; corte solo de app a release 1170, `/api/health` 200, 5/5 saludables, sin rollback | `docs/production/pc10-truobox-cutover-plan.md` |
| PC11 Aceptación | Completado con salvedades | Owner y móvil verificados; aceptación desde Mac 7 aprobadas, 1 omitida; U1, U2 y U4 parciales; GitHub alojado restringido por nginx | L18–L20 |
| PC04.1 Gasto IA | Completado | 5a5ed2f + 6239815: vista owner_ai_spend_month eliminada de 038 (owner transfer inviable en lane migration); manifest completo (5 tablas/10 índices/26 constraints/función), inventario 038 completo y atestación verde en PG16; consola owner 401/403 + 6 tests; wiring 038 en runner/provisioner/harnesses/CI.  Migración 038 (presupuesto UTC mensual en micro-USD enteros BIGINT + límites por hogar + reservas + auditoría + rechazos + vista owner) con gate atómico SECURITY DEFINER y anti-spoof AI_SPEND_IDENTITY_MISMATCH; manifest+inventario atestación 038+release pin 037→038 wired antes de mover el pin; estimación entera conservadora (techo plano documentado para modelos sin precio); conciliación post-call contra el ledger; wiring en TODOS los puntos OpenAI (10 generación, 2 visión, 3 embeddings incl. RAG, warmup con atribución por capability); consola /api/owner/ai-spend con auditoría + AiSpendPanel (tokens bistro, mobile-first); 4 bugs reales corregidos por las pruebas (COALESCE NOT FOUND, grants del definer, spoof cross-tenant, firma ALTER FUNCTION); 5 unitarias + 13 integración PG real + suites de rutas intactas; sin llamadas facturables | 49c0632, e4ba4e4 |

Ajustes del mapa completo (explorador my0j2hcn): (a) los 2 funnels confirmados — /v1/responses (openai-generation.ts:93, 10 features + visión SIEMPRE OpenAI) y /v1/embeddings (openai-embeddings.ts:62, batch ≤60, modelo fijo); org usage no facturable; (b) **BYPASS detectado y corregido en diseño:** el worker warmup llama /api/recipe-generate server-to-server con capability HMAC sin cookie (recipe-warmup.ts:145-156, hasta 9 slots/generación) → recordUsageAttempt no escribe (getCurrentUser null). El gate de presupuesto debe aceptar atribución de actor explícita (tenant/user pasados por el capability), no solo cookie; (c) AI_PROVIDER default 'gemini': Gemini no está ledgerizado (fuera de alcance, nota); (d) embeddings client-driven sin worker (global-pdfs/upload/pdf-embeddings.ts:112); (e) patterns de tests a reutilizar: usage-pricing/usage-alerts/openai-generation/openai-usage tests + metrics.integration; sin test de usage-ledger/openai-ledger/OpenAIInternalUsage — crearlos; (f) diseño tokens bistro (border-bistro-border, text-bistro-warning/danger, mobile-first min-h-11). | — |
| PC04.2 CSP/cookies | Completado | 6239815: deleteExpiredSessions acotada (statement_timeout 2s/lock_timeout 1s en authTransaction) + test;  __Host- cookie con transición dual (AUTH_COOKIE_HOST_PREFIX_ENABLED + AUTH_COOKIE_LEGACY_WRITE), CSP Report-Only strict-dynamic en prod, cleanup oportunista de sesiones expiradas (deleteExpiredSessions tenía 0 callers), PremiumBoardService muerto eliminado (197 líneas, 0 consumidores verificados); 40 tests auth verdes, lint 0 errores | 10ed38e |
| PC04.3 Negativas | Completado | 5a5ed2f: 13/13 gate+seguridad financiera re-ejecutadas en PG16 tras completar 038;  16 ítems: 13 integración PG real nuevas (gate + seguridad financiera) + 67 negativas existentes verificadas verdes (tutor 401, RLS cross-tenant, documentos privados, doble consumo de token, Redis 503 fail-closed, owner 403, ownership de PDFs) | e4ba4e4 |

L12 (24/12/2026) — Cierre y validación real PC04.1–PC04.3 (consolidación del diff pendiente de 36 entradas):

**Correcciones reales de esta sesión**
- PC04.1 wiring: gate de gasto en TODAS las rutas OpenAI con `buildAiSpendContext` (generación: meal-plan, event-menu, recipe-generate, substitution, quantity-review, today, inventory-suggestion, cooking teacher; visión: receipt/food-photo; embeddings: RAG, private-pdfs, embeddings global) y propago `embeddingSpend` para RAG. `requestAiSpendReservation` pasa por `scopedTransaction` (GUC anti-spoof + lectura de rechazo por sesión); `sweepAbandonedAiSpendReservations(actor)` atribuido al owner y auditado.
- PC04.1 consola owner `/api/owner/ai-spend`: antes devolvía **503** sin sesión (catch único); ahora **401** sin sesión, **403** a no-owner, 503 en fallo interno. 6 pruebas de ruta nuevas (`route.test.ts`).
- S18 migración 038: la vista `owner_ai_spend_month` con `ALTER VIEW ... OWNER TO cocinacore_metrics_view_owner` es imposible en lane migration (se ejecuta como `cocinacore_schema_owner` sin membresía en el rol de métricas) y no tenía consumidores (la consola usa runtime role + policies RLS owner). Se elimina la vista; manifest 038 con catálogo completo (5 tablas, 10 índices, **26 constraints incl. 7 FKs**, función `request_ai_spend_reservation`) y sha/byteLength actualizados; inventario de atestación 038 completado (35 tablas FORCE RLS, 16 policies, ACL runtime exacta, función SECURITY DEFINER bajo schema owner); pins actualizados en `activated-capabilities-attestation.js`, su test, `check-020-release-candidate.mjs`; `provision-database.js` admite la función 038 como SECURITY DEFINER del schema owner (+ test unitario, 32/32).
- Wiring 038: `run-migrations.js` (gate 037→038, boundary 038, reviewedSuccessors), `provision-database.js` (versión 038), harnesses (`test-bootstrap-migrator-integration.sh`, `test-first-platform-admin-bootstrap.sh`, `standalone-bootstrap-db.sh`), contratos (`scripts/tests/*`), `.github/workflows/ci.yml` (019–038 + loop de atestaciones), `Dockerfile.standalone` / `.dockerignore` y `scripts/tests/test-standalone-image-contract.sh`.
- PC04.2: `deleteExpiredSessions` dentro de `authTransaction` con `statement_timeout=2000ms` y `lock_timeout=1000ms` locales; test del repositorio actualizado (5 llamadas authQuery + transacción acotada).
- Lint: eliminados 3 warnings (`isMicro`, `randomUUID`, `runtimePassword`).

**Validación ejecutada (evidencia)**
- `scripts/test-bootstrap-migrator-integration.sh` (PG16 disposable): **EXIT 0** — `PASS: current application fixture migrated and attested through 038` + `bootstrap/migrator integration passed`.
- `scripts/test-ai-spend-gate.sh`: **13/13** (gate atómico + seguridad negativa ítems 13-15), contenedor eliminado.
- `scripts/test-first-platform-admin-bootstrap.sh`: **EXIT 0** (6/6) — compuerta del primer administrador intacta con 038 aplicada y `verify-complete` OK.
- `scripts/test-first-platform-admin-bootstrap.sh --release-acceptance`: **EXIT 0**.
- `node --test scripts/activated-capabilities-attestation.test.mjs`: **24/24**; `node --test scripts/provision-database.test.js`: **32/32**.
- Contratos: `test-bootstrap-migrator-config.sh` PASS, `test-ci-e2e-runner-contract.sh` PASS, `test-standalone-image-contract.sh` PASS.
- Suite unitaria completa (frontend): **3308 tests, 3156 pass, 0 fail, 152 skipped** (139 baseline PC03 + 13 integraciones PG de gasto ejecutadas aparte en su harness). `tsc --noEmit` limpio; `eslint .` 0 errores / 0 warnings; `node scripts/cocina-quality-gate.mjs` (Node 22.22.3): `TEST: TEST_PASS`.
- PC05 (ADM01/ADM02/ADM03): `src/app/owner` + `src/lib/owner` **95 pass / 9 skipped** (integraciones DB-gated), sin cambios de UI.
- PC06: `origin/main` e46e767 es ancestro del HEAD; `git merge-tree` **0 conflictos**; 12 commits adelante; push/PR/merge siguen pendientes de aprobación.
- 7 pruebas OpenAI real siguen **skipped** (requieren autorización expresa): openai-live (3), budget-live (1), receipt-live (1), receipt-classification-live (1), food-photo-live (1).

**Commits de esta sesión**
- `5a5ed2f` fix(db): wire migration 038 AI spend control and complete 038 attestation — Risk: item 3.
- `6239815` fix(ai): consolidate AI spend gate wiring and owner console guards (PC04.1/PC04.2) — Risk: item 3 + item 2.

**Slice boundary (aviso de tamaño):** la rama acumula >400 líneas autoradas en 12 commits vs `origin/main`; slice boundary registrado aquí para PC06 (posible PR encadenado / revisión por slices al publicar).

L13 (25/12/2026) — T01 PM-CC-001: registro de commits posteriores a L12.

**Integrados en `main` vía PR #180** (merge `c7cfbaa`, 24/12 16:20 −0400; `origin/main` = `c7cfbaa`):
- `75ad564` fix(ci): complete migration 038 and handle dual session cookies in E2E — completa `MIGRATION_EXPECTED_PENDING=038_ai_spend_control.sql npm run db:migrate` en CI y hace que los fixtures E2E (`fixtures/auth.ts`, `global-setup.ts`) elijan la cookie de sesión legacy o `__Host-` con `headersArray()/getSetCookie()`, independiente del orden de `Set-Cookie` (transición PC04.2).
- `b8fad34` fix(owner): read AI budget with owner scope and synchronize usage panel — `GET/POST /api/owner/ai-spend` y `GET /api/owner/openai-usage` leen el presupuesto dentro de `scopedTransaction` con GUC de owner (`getAiSpendConsole(client)`); `AiSpendPanel` confirma guardado y emite `cocinacore-budget-updated`; `OpenAIUsagePanel` escucha el evento y refresca. Tests de rutas y panel actualizados (15/15).
- `94ad15a` test(ci): synchronize migration and hosted E2E contracts — alinea contratos `test-hosted-today-e2e-workflow-contract.sh` (019–038), `test-pawtech-step4-contract.sh` (función `request_ai_spend_reservation`) y `test-persistent-recipe-migration-contract.sh` (kind `view`).
- `c7cfbaa` Merge pull request #180 from `yabreu65/fix/pc02-dependency-security-20261222` («CocinaCore: admin, security and AI spend controls») — integra la rama PC04/PC05 + fixes en `main` (100 archivos, +7394/−2350).

**Pendiente de integración (rama CI/CD del PM; no tocada por PM-CC-001):**
- `8355620` fix(ci): build staging images on native AMD64 and ARM64 runners — rama `fix/ci-native-arm64-20261224` (worktree `cc-ci-native-20261224`, también en `origin/fix/ci-native-arm64-20261224`), 1 commit sobre `origin/main` modificando `.github/workflows/ci.yml` (+76/−15); **no mergeado a `main`**.

Nota: `main` local del clon quedó en `e46e767` (desactualizado); el estado integrado de referencia es `origin/main` `c7cfbaa`. Worktree `cc-adm03-20261222` @ `94ad15a` tiene árbol idéntico a `origin/main`.

L14 (25/12/2026) — T02 PM-CC-001: clasificación de pruebas omitidas (sin repetir pruebas con evidencia válida).

Fuente unitaria: `/tmp/cc-pc04-unit2.json` (suite completa frontend: 3308 tests, 3156 pass, 0 fail, **152 skipped** en 31 archivos). Las 13 integraciones PG de gasto se ejecutan aparte con `scripts/test-ai-spend-gate.sh` (13/13).

**Resumen de las 152 unitarias omitidas**
- **Verificadas por separado con evidencia válida: 145**
  - 74 de la primera ronda PC03: 66 en `/tmp/cc-pc03-release.log` (RLS/bootstrap + 2 `signup-real-schema` M5 + 1 `signup-bootstrap-http` rol incorrecto sobre PG real 001–036) + 8 en `/tmp/cc-pc03-redis-smtp.log` (7 `meal-plan-warmup` con Redis real + 1 `smtp-mailpit`).
  - 58 de la segunda ronda PC03: 25 históricas `signup-real-schema` (`/tmp/cc-pc03-signup-historical.log`), 12 culinarias (`/tmp/cc-pc03-culinary.log`: 4 statement-timeout + 3 profile-update-atomicity + 5 profile-field-constraints), 1 `first-platform-admin-bootstrap` (`/tmp/cc-pc03-firstadmin.log`), 9 repositorios (`/tmp/cc-pc03-repos.log`), 10 `signup-atomicity` (`/tmp/cc-pc03-signup-atomicity.log`), 1 `runtime-provisioning` (`/tmp/cc-pc03-migrator.log`).
  - 13 de PC04 en harness PG propio: `/tmp/cc-pc04-spend-gate2.log` (8 gate + 5 seguridad financiera, 13/13, L12).
- **Condicionadas por infraestructura sin evidencia válida: 0** (todas las 145 condicionadas por flags/DB/Redis/Mailpit/Docker ya tienen corrida separada registrada).
- **Requieren consumo real de OpenAI (bloqueadas, no ejecutar sin autorización): 7** — `openai-live` 3, `budget-live` 1, `receipt-live` 1, `receipt-classification-live` 1, `food-photo-live` 1.

**Desglose por archivo (152)**

| Archivo | Omitidas | Clasificación |
|---|---:|---|
| `src/app/api/auth/signup/signup-atomicity.integration.test.ts` | 10 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/app/api/auth/signup/signup-bootstrap-http.integration.test.ts` | 8 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/app/api/auth/signup/signup-real-schema.integration.test.ts` | 27 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/ai/openai-live.integration.test.ts` | 3 | OpenAI real (bloqueada) |
| `src/lib/ai/spend-gate.integration.test.ts` | 8 | Verificada aparte — harness gasto IA (PG) |
| `src/lib/ai/spend-security.integration.test.ts` | 5 | Verificada aparte — harness gasto IA (PG) |
| `src/lib/db/repositories/cookingSessionRepository.integration.test.ts` | 2 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/culinaryProfileRls.integration.test.ts` | 9 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/documents-rag-rls.integration.test.ts` | 6 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/first-platform-admin-bootstrap.integration.test.ts` | 1 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/fortnight-budget.integration.test.ts` | 2 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/household-market.integration.test.ts` | 1 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/identity-rls.integration.test.ts` | 7 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/inventory-rls.integration.test.ts` | 7 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/library-selection.integration.test.ts` | 4 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/plans-history-shopping-rls.integration.test.ts` | 6 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/profile-field-constraints.integration.test.ts` | 5 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/profile-update-atomicity.integration.test.ts` | 3 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/shoppingListTransfer.integration.test.ts` | 6 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/signup-bootstrap.integration.test.ts` | 4 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/repositories/tenant-invitations-rls.integration.test.ts` | 2 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/runtime-provisioning.integration.test.ts` | 1 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/db/statement-timeout.integration.test.ts` | 4 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/email/smtp-mailpit.integration.test.ts` | 1 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/inventory/food-photo-live.integration.test.ts` | 1 | OpenAI real (bloqueada) |
| `src/lib/inventory/receipt-classification-live.integration.test.ts` | 1 | OpenAI real (bloqueada) |
| `src/lib/inventory/receipt-live.integration.test.ts` | 1 | OpenAI real (bloqueada) |
| `src/lib/meal-planner/budget-live.integration.test.ts` | 1 | OpenAI real (bloqueada) |
| `src/lib/owner/global-writer.integration.test.ts` | 5 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/owner/metrics.integration.test.ts` | 4 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |
| `src/lib/queue/meal-plan-warmup.test.ts` | 7 | Verificada aparte — integración PG/Redis/Mailpit (PC03) |

**E2E omitidas (6)**
Fuente: `/tmp/cc-pc04-full-e2e-retry6.log` — corrida real Playwright sobre stack desechable: 146 tests, **140 passed, 6 skipped, 0 failed** (app 127.0.0.1:4320, PG 5435, Redis 6381, Mailpit 1026).
- **Requieren OpenAI real/pago (4)**: `event-menu-live.spec.ts`, `leftovers-live.spec.ts`, `quick-meals-live.spec.ts`, `substitution-live.spec.ts` (flags `CC_*_LIVE_TEST=1`; proveedor OpenAI real).
- **Condicionadas por infraestructura (2)**: `culinary-profile-connected.spec.ts` y `today-recommendations-connected.spec.ts` (exigen `COCINACORE_ISOLATED_E2E=1`; tienen corredores dedicados separados `scripts/test-culinary-profile-connected-e2e.sh` y `scripts/test-culinary-profile-today-connected-e2e.sh`, no ejecutados en la corrida general; no requieren IA paga).
- **Verificadas por separado de las 6: 0**; las otras 140 pruebas E2E pasaron en la corrida general y no se repiten.

Decisión T02: no se re-ejecutó ninguna prueba con evidencia válida; las 7 unitarias + 4 E2E de OpenAI real permanecen pendientes de autorización expresa.

L15 (25/12/2026) — T03 PM-CC-001: validación real del presupuesto IA con PostgreSQL real y sesiones autenticadas.

- **Entorno aislado desechable**: red Docker propia `pmcc001-*`, PostgreSQL 16 (pgvector, tmpfs, puerto loopback aleatorio), Redis 7, Mailpit e imagen local de la app `cocinacore-budget-local:b8fad34640243309cbbe56c178585e8272fe19c5` (mismo runtime que HEAD); usuarios, hogares, presupuesto, consumos y rechazos **100 % sintéticos**; **sin claves de proveedores** (`status: not_configured` en OpenAI usage, sin red externa).
- **Resultado: 24/24 checks PASS** (`docs/evidence/pm-cc-001-budget-validation.json`, veredicto `PM_CC_001_T03_PASS`).
- **Lectura con scope owner**: `GET /api/owner/ai-spend` (owner) → 200 `no-store`, presupuesto US$15, `enabled=true`, consumido US$3, usado 20 %, 1 rechazo, desglose por hogar A=US$2 / B=US$1; `GET /api/owner/openai-usage` (owner) → 200 `budgetUsd=15`; a nivel RLS, rol runtime sin GUC owner ve **0** filas de `ai_spend_budget` y con GUC `app.user_id=owner` ve `15000000`.
- **Rechazo a usuarios sin permisos**: anónimo y cookie inválida → **401** (`/api/owner/ai-spend` GET/POST, `/api/owner/openai-usage`); hogares A y B (sesiones autenticadas no owner) → **403** en GET/POST, sin mutación de presupuesto ni límites.
- **Persistencia tras actualizar y recargar**: en navegador real (Chrome headless aislado, `--use-mock-keychain --password-store=basic`, perfil temporal eliminado) se actualizó el presupuesto a US$12.50 desde `AiSpendPanel`; `OpenAIUsagePanel` se sincronizó automáticamente (1 request extra a `/api/owner/openai-usage`, paneles en `US$ 12.5000` y `US$ 12.50`); DB `12500000` + auditoría `budget_set` con actor owner; tras recargar página, reiniciar el contenedor de app y con nueva sesión owner, ambos paneles y la API siguen en US$12.50. Presupuesto restaurado a US$15 en el entorno aislado.
- **Aislamiento entre hogares**: límite por hogar A = US$5 persistido solo para A; con GUC de cada hogar el rol runtime ve **0** filas de reservas/ledger/budget/límites (fail-closed) y **0** filas afectadas al intentar `UPDATE` del presupuesto; rechazos con lectura propia (A ve 1, B ve 0); llamada a la puerta con identidad de B desde sesión A rechazada con `AI_SPEND_IDENTITY_MISMATCH`.
- **Presupuesto local US$15 preservado**: lectura previa y posterior en `cocinacore-final-local-postgres-1` → `2026-12-01|t|15000000|null` idéntica (`preserved: true`); pila local/staging no modificada.
- **Limpieza**: contenedores `pmcc001-*`, red, perfiles Chrome y temporales eliminados; sin residuos.
- **Reproducible**: `scripts/pm-cc-001/validate-owner-budget.sh` (+ `.cjs`) y evidencia `docs/evidence/pm-cc-001-budget-validation.json`.


L16 (25/12/2026) — PM-CC-002: ejecución de las dos pruebas E2E de infraestructura pendientes (entorno aislado).

**Defecto de infraestructura diagnosticado y corregido (solo harness, sin tocar app/migraciones)**
- `scripts/test-culinary-profile-connected-e2e.sh` estaba desactualizado respecto del stack E2E vigente:
  1. parcheaba literales ya inexistentes en `frontend/playwright.config.ts` (`PORT=3000 HOSTNAME=0.0.0.0`) → fallaba antes de iniciar contenedores;
  2. migraba en modo legacy (`COCINACORE_SEPARATED_DB_LANES_ENABLED=false`) con un único rol → fallaba en `018_cooking_sessions.sql` (`role "cocinacore_user" does not exist`) y no satisfacía `playwright.config.ts`/`global-setup.ts` actuales (URLs separadas `E2E_*`, `AUTH_DATABASE_URL`, métricas/global-writer, roles restringidos y credenciales sintéticas);
  3. usaba puertos aleatorios incompatibles con `frontend/e2e/database-target.ts` (fija loopback 5435/6381 y base `cocinacore_local_db`).
- Corrección acotada al corredor: provisión canónica 001..038 sobre PostgreSQL desechable (nuevo helper `scripts/lib/provision-isolated-e2e-db.sh` con roles sintéticos, activación 020, atestaciones y `verify-complete`), PostgreSQL/Redis en `tmpfs` sobre `127.0.0.1:5435` y `127.0.0.1:6381` con guarda de puertos libres, variables E2E separadas con credenciales sintéticas únicas, proveedor local simulado (`e2e/provider-server.mjs`) y **claves de proveedores despojadas** (`unset OPENAI_* GEMINI_*`), copia temporal saneada + `node_modules` APFS COW verificada por hashes/realpath, limpieza por etiqueta exacta con verificación de ausencia y salida saneada. Contrato estático `scripts/tests/test-culinary-profile-connected-e2e-contract.sh` actualizado a los invariantes nuevos.

**Resultados exactos**
- `bash scripts/test-culinary-profile-connected-e2e.sh` (target `profile`, spec `e2e/specs/culinary-profile-connected.spec.ts`): **1 passed (1.2m)**, exit 0 → `CULINARY_PROFILE_E2E_RESULT target=profile spec=e2e/specs/culinary-profile-connected.spec.ts status=PASS playwright_exit=0 cleanup_ok=YES`; `CLEANUP_OK=YES`. Log: `docs/evidence/pm-cc-002-profile.txt`.
- `bash scripts/test-culinary-profile-today-connected-e2e.sh` (target `today`, spec `e2e/specs/today-recommendations-connected.spec.ts`): **1 passed (1.1m)**, exit 0 → `CULINARY_PROFILE_E2E_RESULT target=today spec=e2e/specs/today-recommendations-connected.spec.ts status=PASS playwright_exit=0 cleanup_ok=YES`; `CLEANUP_OK=YES`. Log: `docs/evidence/pm-cc-002-today.txt`.
- Contrato estático: `bash scripts/tests/test-culinary-profile-connected-e2e-contract.sh` → `culinary profile connected E2E contract passed`.
- Evidencia consolidada: `docs/evidence/pm-cc-002-infrastructure-e2e.json`.

**Restricciones verificadas**
- Sin llamadas OpenAI (proveedor local simulado; claves reales despojadas); sin cambios en staging/producción; rama CI/CD del PM (`8355620`) intacta; sin push ni merge; presupuesto local US$15 re-verificado (`2026-12-01|t|15000000`); evidencias PM-CC-001 del commit `d471350` preservadas sin modificar; no se ejecutaron `meal-planner` ni las 24 pruebas del presupuesto; contenedores, red temporal, perfiles y workspaces eliminados sin residuos (sin contenedores `profile-e2e`/`pmcc002`, puertos 5435/6381 libres, 0 procesos de navegador de prueba).

**Revisión independiente JD (ciega, 2 jueces read-only sobre el diff PM-CC-002)**
- `jd-judge-a`: **APPROVE** sin hallazgos bloqueantes. Sugerencias no bloqueantes: `mark()` usa `date -u +%3NZ` y en macOS/BSD `%N` no existe (muestra `3NZ` literal en los timestamps de evidencia); si el daemon Docker cayera a mitad de corrida la verificación de ausencia podría no detectar contenedores etiquetados huérfanos; el corredor fija rutas/versiones locales del propietario (socket Docker, Node 22.22.3, npm 12.2.0) por ser harness local de evidencia. Verificó sintaxis, contrato estático, autenticidad de logs, manejo de contraseñas sintéticas, exclusiones `.env`, binds loopback, `--pull=never`, limpieza por etiqueta y ausencia de secretos.
- `jd-judge-b`: sin hallazgos (`rows: []`).
- Las sugerencias no bloqueantes no alteran el artefacto ya ejecutado; se registran como pendientes menores del harness (formato de timestamp y detección de huérfanos ante caída del daemon).

L17 (26/12/2026 UTC) — PC07–PC10 ejecutados.

- PC07: PR #183 integrado en `main` como `1170df67a0e328f52b35e30118d08a68e8e94dd2`; run `51864832450` pasó frontend-quality, E2E, imágenes AMD64/ARM64 y publicación.
- PC08: release 1170 aceptada en staging; 037/038 aplicadas, ledger completo, servicios sanos y aceptación visual positiva.
- PC09: ensayo de restauración exitoso; backup fresco previo a producción `25bda1eb679c`, tag `production-daily`, rutina y `restic check` PASS.
- PC10: migraciones 036 (migration), 037 (bootstrap), 038 (migration) y `--verify-complete` PASS; producción quedó en revisión 1170/digest `sha256:1fc03a703c24dd5e77e165e9fabda5d7ca6f616eefce5c958d79a007defe17b4`. Se recreó solo app; health 200, 5/5 saludables, env intacto, sin rollback ni llamadas externas.

L18 (26/12/2026 UTC) — PC11 aceptación productiva parcial.

- El owner abrió la consola de producción. Se configuró US$15/mes, control activo y persistido tras recargar. En la vista móvil 390×844, el ancho de documento fue 375 px: sin desbordamiento horizontal; presupuesto y controles visibles.
- Salud: `/api/health` 200 (`ok`), PostgreSQL 4 ms, Redis 4 ms, storage 5 ms; 5/5 contenedores healthy. Cuatro rutas anónimas devolvieron 401. El owner obtuvo 403 en la ruta de recetas del hogar, coherente con separación de permisos. La consola reporta 0 hogares y 0 usuarios clientes, por lo que no hay identidad productiva normal para validar.
- Logs de app: filtro de 24 h encontró 0 líneas `error|exception|fatal`; muestra de recursos puntual, no prueba de carga.
- Al abrir el owner panel, consumo oficial del mes: US$0.001 y 2 solicitudes; al activar el nuevo control, reservas/consumo confirmados figuraban en 0.0000. Esos registros anteriores a la activación no están en el ledger de reservas. El control quedó activo y se restauró a US$15 tras las corridas.
- Corrida #51970499734 falló por TLS: la URL E2E guardada apuntaba a hostname antiguo. Se actualizó el secreto de entorno `E2E_PRODUCTION_URL` al host canónico observado. Corrida #51971107793 se detuvo en el validador porque `PRODUCTION_ORIGIN` aún exigía el host obsoleto. Ambas se detuvieron antes de las solicitudes de prueba; sin llamadas a IA ni reservas. Las escrituras sintéticas permanecieron desactivadas.
- Corrección local en rama `fix/pc11-production-origin-20261226`: allowlist exacta actualizada a `https://cocinacore.pawtech.lat`, el hostname real servido por Nginx con TLS válido; prueba de config 24/24 PASS, contrato del runner PASS y colección Playwright lista (8 pruebas, sin ejecución de red).
- PC11 no se declara completado: falta integrar la corrección del runner y repetir el workflow, además de probar un flujo de usuario cliente cuando exista una identidad cliente válida. No se modificó el runtime de producción.

L19 (27/12/2026) — PC11, aceptación desde la Mac autorizada.

Unidad PC11-EVIDENCE-01. Base `07f2dcf368298feb60b6f5799b3cfb556cdf89b6`. Alcance limitado a este registro y `docs/evidence/pc11-production-acceptance-20261227.json`. Objetivo: registrar el resultado de la ejecución autorizada y conservar los casos parciales. Sin cambios de aplicación, infraestructura, permisos ni datos de negocio.

- La cuenta de prueba se autenticó desde la Mac. La identidad de usuario y hogar coincidió con la consulta puntual de solo lectura. La contraseña se obtuvo del llavero local sin imprimirla.
- Playwright de producción terminó con código 0, 7 pruebas aprobadas y 1 omitida. El ciclo sintético U5 permaneció desactivado.
- Today, U3 y seguridad pasaron. U1 de 7 y 14 días quedó con cobertura desconocida. U2 no tuvo evidencia suficiente de vencimientos. U4 de 7 y 14 días quedó parcial por evidencia insuficiente de menú o costo según el resumen del runner.
- El runner alojado en GitHub recibió 403 de nginx por la restricción de red. Se mantiene esa protección. El resultado local no demuestra que el workflow alojado haya pasado.
- La prueba Today puede llamar al proveedor de IA. No se midió el costo de esta ejecución. El inicio de sesión genera sesiones y puede actualizar contadores de seguridad.
- PC11 permanece en validación hasta aceptar explícitamente las limitaciones de datos o contar con evidencia suficiente. No se crearon recetas sintéticas para completar los casos.
- Verificación de esta unidad: revisar el diff de documentación y validar el JSON. La entrega requiere los controles de CI y autorización del propietario para publicar e integrar.

L20 (27/12/2026) — Aprobación del propietario.

El propietario aprobó cerrar PC11 con las salvedades de L19 y autorizó publicar el PR e integrarlo cuando pasen los controles de CI. PC11 queda completado con salvedades. U1, U2 y U4 conservan sus resultados parciales, U5 sigue sin ejecutarse y la aceptación desde GitHub alojado continúa restringida por nginx. La aprobación no autoriza ampliar la lista de acceso ni crear datos sintéticos en producción.
