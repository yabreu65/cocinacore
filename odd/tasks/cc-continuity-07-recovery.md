# CocinaCore — Continuidad integral punto 07 y recuperación

Auditoría, recuperación y finalización del punto 07 (mercado familiar, compras offline, productos alimenticios y del hogar) sobre la copia `cc-loading-ux-20261217`.

## Specs

- S1 — Recuperar la copia de trabajo `~/proyectos/cocinacore-worktrees/cc-loading-ux-20261217` (detached HEAD en `8d075d56ed49b9b0eaf6a2e56e41561377805ba2`) preservando el trabajo sin commitear y creando rama de recuperación. Sin `git reset --hard` ni `git clean` sin autorización.
- S2 — Resolver el error `Database provisioning failed: ACTIVATED_CAPABILITIES_MISMATCH: ACTIVATED_CAPABILITIES_RLS_MISMATCH` corrigiendo la causa raíz (no desactivar RLS, no ampliar permisos, no eliminar verificaciones) y agregando pruebas de regresión. Solo bases temporales y aisladas.
- S3 — Presupuesto de alimentación solo contabiliza alimentos: caso $100.000 presupuesto, $35.000 alimentos, $15.000 hogar, total $50.000 → gasto alimenticio $35.000, hogar $15.000, general $50.000, disponible $65.000. El cálculo histórico no depende de la existencia actual del producto en la despensa.
- S4 — Recorrido integral del mercado familiar (selección → lista → offline → reconexión → sincronización → clasificación → despensa alimenticia/hogar → gastos y presupuesto). Productos del hogar nunca como ingredientes en recetas/recomendaciones/planificación/aprovechamiento.
- S5 — Inventario de desarrollos pendientes (loading UX, guía primeros pasos, presupuesto quincenal, mercado familiar, despensa del hogar, ledger OpenAI, superadmin, alertas OpenAI, migración 034, seguridad, aceptación) y funcionalidades V2 (A01–A07, B01–B07, C01–C05), sin re-desarrollar lo terminado.
- S6 — Regresión integral y validación estable: unit, integración, PostgreSQL aislado, migraciones desde base vacía, upgrade, reprovisionamiento idempotente, RLS, contratos API, ESLint, TypeScript, build producción, Playwright, móvil, OpenAI controlado, Docker local, CI.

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
