# Standalone operations image: package migration 032-034 attestations

Branch: fix/standalone-operations-attestations-20261219 (from 2f9ad1a). Delivery: local commit only (ChatGPT pushes and opens the PR); no production/staging/Docker stable/DB changes. Test runner: `sh scripts/tests/test-standalone-image-contract.sh --context` with `HOME=/Users/yoryiabreu` (docker buildx plugin lives there) plus local Docker builds of the operations and runtime targets.

## Specs

- S1: "La ejecución posterior al merge del PR #173 falló al publicar la imagen Docker de operaciones." "Run: 50426228684." "Job: 155594645216." "Error:" `frontend/scripts/activated-capabilities-033-inventory.sql: not found.`
- S2: "Investiga Dockerfile.standalone y Dockerfile.standalone.dockerignore, incluyendo todos los archivos correspondientes a las migraciones 032, 033 y 034."
- S3: "Confirma la causa raíz, crea una rama de corrección, implementa las pruebas de regresión y valida las imágenes runtime y operations."
- S4: "Registra tiempo, consumo de tokens y resultados de Flash para evaluar su rendimiento."
- S5: "La Mac tiene 13 GiB libres. Evita construcciones innecesarias y no elimines datos ni imágenes activas."
- S6: "Prepara el commit para que ChatGPT realice el push y abra el PR."
- S7: "No actualices Docker estable, staging, producción ni bases de datos persistentes todavía."
- S8: "Inicia una nueva tarea ODD/RDD utilizando exclusivamente DeepSeek Flash en todos los agentes."

## Tasks

- T1 (S1,S2): Confirm root cause across Dockerfile.standalone, Dockerfile.standalone.dockerignore and 032/033/034 artifacts — route: inline — status: done (pre-fix build failed at Dockerfile.standalone:37 with "/frontend/scripts/activated-capabilities-033-inventory.sql": not found)
- T2 (S3,S8): Create fix branch and ODD tracking — route: inline — status: done (branch fix/standalone-operations-attestations-20261219 from 2f9ad1a, active profile DeepSeek-Flash-Only)
- T3 (S3): Add regression tests for standalone image attestation packaging (observe RED) — route: inline — status: done (RED: standalone image contract: missing context input frontend/scripts/activated-capabilities-032-inventory.sql; dynamic check broadened to all operations COPY sources after verifier advisory)
- T4 (S2,S3): Fix Dockerfile.standalone and Dockerfile.standalone.dockerignore (observe GREEN) — route: inline — status: done (GREEN: static PASS + context canary PASS)
- T5 (S3,S5): Validate operations and runtime images with minimal builds — route: inline/background — status: done (ops build + loader 027-034 PASS + files PASS; runtime build + RUNTIME_CONTRACT PASS)
- T6 (S3): Independent verification (gentle-ai-verify, DeepSeek Flash) and native RDD review — route: verify/native — status: done (verifier task mxulun7a-1-a6sp; native lineage review-1ef4b2dcb78f0f3b closed native-approved with authority burned)
- T7 (S4,S6): Record time, token usage and Flash results; prepare local commit (no push) — route: inline — status: done (commit f782c6d + docs commit; metrics in L8)
- T8 (S7): Confirm no stable/staging/production/Docker/DB mutation — route: inline — status: done (local-only validation tags; no push, deploy, DB or stable-tag changes)

## Log

- L1 (2026-12-19): Solicitud original del usuario:
"Inicia una nueva tarea ODD/RDD utilizando exclusivamente DeepSeek Flash en todos los agentes.

Main local y GitHub están sincronizados en 2f9ad1a.

La ejecución posterior al merge del PR #173 falló al publicar la imagen Docker de operaciones.

Run: 50426228684.
Job: 155594645216.

Error:
frontend/scripts/activated-capabilities-033-inventory.sql: not found.

Investiga Dockerfile.standalone y Dockerfile.standalone.dockerignore, incluyendo todos los archivos correspondientes a las migraciones 032, 033 y 034.

Confirma la causa raíz, crea una rama de corrección, implementa las pruebas de regresión y valida las imágenes runtime y operations.

Registra tiempo, consumo de tokens y resultados de Flash para evaluar su rendimiento.

La Mac tiene 13 GiB libres. Evita construcciones innecesarias y no elimines datos ni imágenes activas.

Prepara el commit para que ChatGPT realice el push y abra el PR.

No actualices Docker estable, staging, producción ni bases de datos persistentes todavía."
- L2 (2026-12-19): Causa raíz confirmada. `Dockerfile.standalone` operations (línea 37) copiaba `activated-capabilities-032-inventory.sql` y `033-inventory.sql`, pero el allowlist de `Dockerfile.standalone.dockerignore` terminaba en `031-inventory.sql`, así que el contexto excluía 032/033; además faltaban `034-inventory.sql` y `034-ledger.sql` en Dockerfile y en el allowlist, requeridos por `activated-capabilities-attestation.js` (versión 034) y por el paso CI `PASS packaged attestation loader` (versiones 027-034). El test `scripts/tests/test-standalone-image-contract.sh` solo cubría hasta 031, por eso no detectó el drift. Reproducción real pre-fix con `docker buildx build --file Dockerfile.standalone --target operations`: falló en `Dockerfile.standalone:37` con `"/frontend/scripts/activated-capabilities-033-inventory.sql": not found` (base, deps y ops-deps estaban CACHED).
- L3 (2026-12-19): Pruebas de regresión (RED→GREEN). Se extendió `scripts/tests/test-standalone-image-contract.sh`: allowlist+COPY para 032/033/034-inventory y 034-ledger, verificación de los SQL 032/033/034 en db/migrations, check dinámico de que todo `frontend/scripts/*` copiado por operations esté allowlisted, y canary de contexto con esos archivos. RED observado antes del fix: `missing context input frontend/scripts/activated-capabilities-032-inventory.sql`. GREEN tras el fix: `standalone image contract: PASS` y `standalone context canary: PASS`.
- L4 (2026-12-19): Validación local de la imagen `operations` (target `operations` de `Dockerfile.standalone`, tag local `cocinacore-standalone-validate:operations-20261219`): build OK; loader empaquetado `027-034` PASS como usuario `nextjs` (`PASS packaged attestation loader 027-034`); presentes en imagen `032/033/034-inventory.sql`, `034-ledger.sql` y `db/migrations/032/033/034` (`OPS_FILES=OK`). Nota local: el primer run falló con `EACCES` sobre `021-attestation.sql` porque el checkout local tiene esos SQL en modo 600 (git no guarda ese modo; en CI son 644); la revalidación normalizó permisos temporalmente (solo lectura) y los restauró al terminar.
- L5 (2026-12-19): Validación local de la imagen `runtime` (target `runtime`, tag local `cocinacore-standalone-validate:runtime-20261219`): build OK y contrato runtime OK (`test -f /app/server.js`, ausencia de `/app/scripts/bootstrap-first-platform-admin.js` y `/app/db/migrations`). Builds reutilizaron capas cacheadas donde fue posible; no se eliminaron imágenes, contenedores, volúmenes ni datos, y no se tocó Docker estable/staging/producción ni bases persistentes.
- L6 (2026-12-19): Verificación independiente `gentle-ai-verify` (DeepSeek Flash, task `mxulun7a-1-a6sp`): S1/S2/S3/S5/S7 cumplidos; sin exposición de secretos ni regresión de runtime; probes A/B/C fallaron como se esperaba. Caveat de evidencia: `PASS packaged attestation loader 027-034`, `OPS_LOADER=OK` y `OPS_FILES=OK` están en el job log `/Users/yoryiabreu/.local/share/gentle-shell/install/tmp/gpsDgdWT/gentle-jobs-5813MG/job-4.log` (no en los logs de build en `/tmp`); confirmados. Advisory: el scan dinámico solo cubría `frontend/scripts/*`; un `COPY scripts/...` futuro sin allowlist pasaba.
- L7 (2026-12-19): Advisory adoptado. El check dinámico de `scripts/tests/test-standalone-image-contract.sh` ahora recorre todos los orígenes `COPY` del stage `operations` (`frontend/scripts/*`, `scripts/provision-*`, `db/migrations`), requiere `!path` o `!path/` en el `.dockerignore` y excluye destinos (`./`, `/app/`) y `--from=`. Re-ejecutados test estático y canary de contexto: PASS. Fixtures temporales del verificador eliminados.
- L8 (2026-12-19): Revisión nativa RDD cerrada. Lineage `review-1ef4b2dcb78f0f3b`, target `sha256:7c8a357a15dfacaa6f5cdf2ba5065f7421dc06da7ef195cc317d7f99e26a3ab7`, sobre commit `f782c6d` (base `2f9ad1a`), outcome `native-approved-acknowledgement-completed`, autoridad quemada (`gentle-ai.review-acknowledged/v1`, delivery `ordinary-repository-policy`). Forecast devuelto: `gentle_review_capture_group` status blocked, outcome `reviewer-model-run-forecast`, `transport: pi_host_relay`, `model_runs: 2`, `lenses: [review-risk, review-reliability]`; blocker category `consent`, scope `review-step`, actor `user` (confirmación de model-run resuelta por el host). Reviewers DeepSeek Flash: `review-risk` durationMs 16328, usage input 11327 / output 3921 / reasoning 3686 / totalTokens 15248, cost 0.0081033 USD; `review-reliability` durationMs 32855, usage input 11344 / output 8287 / reasoning 8039 / totalTokens 19631, cost 0.0133476 USD. Métricas facade: elapsed_ms 5257336, START 5211552 ms. Sin push ni cambios en Docker estable, staging, producción ni bases persistentes; solo imágenes locales `cocinacore-standalone-validate:*`.
- L9 (2026-12-19): Registro de rendimiento DeepSeek Flash (todos los agentes `deepseek/deepseek-flash`): padre 52 mensajes asistente, input 88525, output 62577, cacheRead 4839936, reasoning 40785, totalTokens 4991038, coste estimado 0.13069 USD; verificador 7 mensajes, input 30256, output 7826, cacheRead 140416, reasoning 3306, totalTokens 178498, coste 0.01931 USD, duración 46.9 s; reviewers RDD `review-risk` 15248 tokens / 16.3 s / 0.0081033 USD y `review-reliability` 19631 tokens / 32.9 s / 0.0133476 USD. Total ≈5,204,415 tokens y ≈0.17145 USD. Tiempos medidos: commit 14 s cada uno con quality gate Vitest PASS, build repro 3 s (capas CACHED), build `operations` 1m52s el primer run y 6 s la revalidación, build `runtime` 3m26s; el reloj del entorno saltó durante el START de la revisión nativa (facade elapsed_ms 5,257,336; START 5,211,552 ms). Disco: 13 GiB libres al inicio, 11 GiB al cierre; sin borrar imágenes ni datos. Commits locales: `f782c6d` (fix) y `84f0df1` (docs ODD); sin push.
