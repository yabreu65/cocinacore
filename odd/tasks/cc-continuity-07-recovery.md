# CocinaCore — Continuidad integral punto 07 y recuperación

Auditoría, recuperación y finalización del punto 07 (mercado familiar, compras offline, productos alimenticios y del hogar) sobre la copia `cc-loading-ux-20261217`.

## Specs

- S1 — Recuperar la copia de trabajo `~/proyectos/cocinacore-worktrees/cc-loading-ux-20261217` (detached HEAD en `8d075d56ed49b9b0eaf6a2e56e41561377805ba2`) preservando el trabajo sin commitear y creando rama de recuperación. Sin `git reset --hard` ni `git clean` sin autorización.
- S2 — Resolver el error `Database provisioning failed: ACTIVATED_CAPABILITIES_MISMATCH: ACTIVATED_CAPABILITIES_RLS_MISMATCH` corrigiendo la causa raíz (no desactivar RLS, no ampliar permisos, no eliminar verificaciones) y agregando pruebas de regresión. Solo bases temporales y aisladas.
- S3 — Presupuesto de alimentación solo contabiliza alimentos: caso $100.000 presupuesto, $35.000 alimentos, $15.000 hogar, total $50.000 → gasto alimenticio $35.000, hogar $15.000, general $50.000, disponible $65.000. El cálculo histórico no depende de la existencia actual del producto en la despensa.
- S4 — Recorrido integral del mercado familiar (selección → lista → offline → reconexión → sincronización → clasificación → despensa alimenticia/hogar → gastos y presupuesto). Productos del hogar nunca como ingredientes en recetas/recomendaciones/planificación/aprovechamiento.
- S5 — Inventario de desarrollos pendientes (loading UX, guía primeros pasos, presupuesto quincenal, mercado familiar, despensa del hogar, ledger OpenAI, superadmin, alertas OpenAI, migración 034, seguridad, aceptación) y funcionalidades V2 (A01–A07, B01–B07, C01–C05), sin re-desarrollar lo terminado.
- S6 — Regresión integral y validación estable: unit, integración, PostgreSQL aislado, migraciones desde base vacía, upgrade, reprovisionamiento idempotente, RLS, contratos API, ESLint, TypeScript, build producción, Playwright, móvil, OpenAI controlado, Docker local, CI.
- S7 — Gasto del hogar explícito (S5): métrica/endpoint de gasto en productos del hogar separada de alimenticio y general; UI de economía con alimenticio, hogar, total supermercado, disponible alimenticio e historial de ambos. Histórico clasificado aunque el producto se archive/elimine (no depender de existencia actual).
- S8 — Facturas mixtas (S6): el escaneo reconoce alimentos y productos del hogar, propone food/household, revisión antes de confirmar, corrección de clasificación, actualiza la despensa correspondiente y gastos/presupuesto, evita duplicados; nunca alimenta el asistente culinario; ambiguo pide confirmación; conserva animación de escaneo móvil.
- S9 — Build y entorno (S7): resolver symlink node_modules (npm ci con lockfile, preservando dependencias compartidas) y build de producción exitoso.
- S10 — Aceptación integral (S9) + integración (S10): vitest/tsc/eslint/build/playwright/pg aislado/migraciones/reprovisionamiento/RLS/aislamiento/offline/facturas mixtas/presupuestos/despensas/ledger OpenAI/regresión V2; prueba OpenAI controlada; preparar app local para revisión visual; commit + push + PR + CI en verde (sin merge ni staging/producción).

## Tasks

- T1 (S1) Recuperar copia de trabajo con rama segura. Route: inline. Commit: feat/cc-loading-ux-20261217 (rama, no commit aun).
- T2 (S2,S5) Diagnóstico causa raíz RLS e inventario. Route: gentle-ai-explore.
- T3 (S2) Corregir causa raíz RLS + regresión. Route: gentle-ai-worker.
- T4 (S3) Validar presupuesto alimentación. Route: gentle-ai-worker.
- T5 (S4) Validar recorrido mercado familiar. Route: gentle-ai-worker.
- T6 (S6) Regresión integral. Route: inline/worker.
- T7 (S5) Inventario pendientes y V2. Route: gentle-ai-explore.
- T8 Informe final. Route: inline.

## Log

- L1 (2026-12-18) Petición original: "Asume la responsabilidad técnica del desarrollo pendiente de CocinaCore... recupera el estado real, corrige los problemas y completa las funcionalidades... Comienza ahora con la recuperación segura de la copia cc-loading-ux-20261217. Resuelve ACTIVATED_CAPABILITIES_RLS_MISMATCH, completa el punto 07, ejecuta la regresión integral."
- L2 (2026-12-18) Estado Git confirmado: worktree detached en 8d075d5 = main(948ea42)+5 commits; main==origin/main==948ea42. Creada rama feat/cc-loading-ux-20261217.
- L3 (2026-12-18) Causa raíz RLS_MISMATCH: `provision-database.js` no registraba `['034_openai_usage_ledger.sql','034']` en CAPABILITY_ATTESTATION_MIGRATIONS; con 034 aplicada el `find` resolvía contrato 033 (28 tablas RLS) contra esquema con 29. Fix: entrada 034 + helper `resolveCapabilityAttestationVersion` + 3 tests de regresión.
- L4 (2026-12-18) Segundo bug destapado: `manifest.json` declaraba los 3 índices de 034 con prefijo `public.` espurio (`public.openai_usage_ledger_family_idx` en vez de `openai_usage_ledger.openai_usage_ledger_family_idx`) → BASELINE_MISMATCH. Corregido.
- L5 (2026-12-18) Propagación 034 a `standalone-bootstrap-db.sh`, `test-bootstrap-migrator-config.sh`, `ci.yml` (MIGRATION_EXPECTED_PENDING + CURRENT_MIGRATION_COUNT=34 + nombre de step + lista de versiones).
- L6 (2026-12-18) Verificación: `test-first-platform-admin-bootstrap.sh --repository-acceptance` PASS (migraciones 001-034, reprovisionamiento, 8 tests integración); `test-bootstrap-migrator-config.sh` PASS; gate Vitest completo TEST_PASS. Commit recovery `0934a91`.
- L7 (2026-12-18) ESLint: 17 errores de tipado `any` en el ledger OpenAI (route.ts, OpenAIInternalUsage.tsx, usage-pricing.ts) corregidos a tipos explícitos (0 errores, tsc 0). Regresión S3: test SQL-contract en budgetSpendRepository.test.ts que asegura `i.item_kind = 'food'` (RED/GREEN). tsc y lint en verde; build local bloqueado por symlink de node_modules (entorno, no código).
- L8 (2026-12-18) Verificación S3/S4 (279 tests unitarios enfocados PASS): código correcto; hallazgos — sin métrica dedicada de gasto hogar (derivable general−alimenticio) y facturas no registran ítems household (solo líneas food), ambas decisiones de producto pendientes.
- L9 (2026-12-18) S7: symlink node_modules reemplazado por `npm ci` real (618 paquetes); build de producción PASS. S8: eliminado contenedor desechable cc-household-contract-20261217 (solo contenedor, volumen intacto).
- L10 (2026-12-18) S5 (commit 152e2d4): householdSpendRepository + /api/shopping-list/household-spend + EconomyOverview con alimentación/hogar/total/disponible/historial. S6 (commit 2c832ef): facturas mixtas food/household con revisión y corrección. Tests enfocados 73 PASS, tsc 0, eslint 0.
- L11 (2026-12-18) S9: build PASS, Vitest 3040 passed/138 skipped, tsc 0, eslint 0, aceptación PostgreSQL aislado PASS (001-034 + reprovisionamiento). Playwright/OpenAI-live/app-local BLOQUEADOS por .env.local (política de seguridad). S10 push BLOQUEADO por falta de credenciales GitHub en sandbox (gh no instalado, https sin credencial, ssh bloqueado).
