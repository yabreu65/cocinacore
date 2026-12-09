# F01 — disponibilidad y coherencia de recetas
Base: aeb1845d8d1f38eedf54d80102fa61c586b0b0d7
Rama: fix/cc-staging-acceptance-20261207.
## Unidad F01-A
Transmitir intención explícita de lista cerrada desde asistente; exigir al menos un nombre confirmado, sin ingredientes básicos implícitos. Validar lista estructurada en servidor para respuestas nuevas y cacheadas, separar clave de caché, preservar restricciones del perfil y alcance RAG. El modo por nombre y sorpresa conservan el comportamiento previo. Normalización existente de nombres, sin inferir equivalencias de composición, cantidades ni disponibilidad física. Si no hay propuesta, devolver mensaje comprensible; extras solo si el usuario los añade explícitamente.
Alcance: asistente, contrato de petición, construcción del prompt, guard de ingredientes declarados, pruebas unitarias y ajustes de escenarios E2E afectados. Sin cambios de DB, proveedor, Docker ni despliegue.
Aceptación: arroz/tomate/huevo, plurales/acento, rechazo de aceite/sal/agua u otros no elegidos en filas, RAG/free y caché, entrada vacía, modo libre no regresiona, errores sin persistencia. F01-B pendiente: coherencia semántica de pasos, cantidades y preparación del planificador; no declarar garantía sobre prosa libre con la comprobación de filas.

## Evidencia F01-A
- Implementación local: lista cerrada explícita, validación de filas antes de persistencia/cache, contexto de caché separado, rechazo comprensible sin relajar restricciones ni modo abierto.
- Focal 201 PASS; regresión 2525 PASS, 126 skipped; TypeScript y ESLint focal PASS; diff check PASS. Logs /tmp/cc-f01a-{focused,tsc,lint,regression}.log.
- Build por defecto Turbopack bloqueado por node_modules enlazado fuera del root del worktree; build Next --webpack PASS (44.93 s). Logs /tmp/cc-f01a-build.log y /tmp/cc-f01a-build-webpack.log. No se alteraron dependencias ni configuración del compilador.
- F01-A implementada, no cerrada formalmente: falta E2E conectado y prueba real de proveedor en candidato. F01-B aún pendiente, incluidas menciones no declaradas en prosa, coherencia de cantidades y preparación del planificador. La validación exacta de filas no garantiza exhaustividad semántica de texto libre.
- Sin commit, push, merge, imágenes Docker ni actualización de runtimes. Cambio preexistente .atl/skill-registry.md excluido.

## Unidad F01-B — evidencia local
- La preparación solicitada desde el menú transmite sus ingredientes y cantidades totales. En servidor se compara fila a fila y se admiten unidades físicamente equivalentes con aritmética exacta. Se rechazan incorporaciones, omisiones y cambios de cantidad; una cantidad desconocida se mantiene sin inventar.
- Tanto resultados nuevos como cacheados pasan controles adicionales de menciones comunes no declaradas y cantidades explícitas de ingredientes superiores al total declarado. Se separa la clave de caché por cantidades del menú. La generación libre no cambia.
- Reproducción de staging: comino, tomate, sal y agua agregados solamente en pasos provocan rechazo controlado antes de persistir; 200 g de arroz frente a 100 g declarados también. El servidor no altera el inventario ni el plan.
- Límites: el control léxico cubre un vocabulario acotado; no identifica todos los ingredientes, sinónimos, cantidades en lenguaje libre o acumulación de consumos por paso. Puede requerir regeneración de una preparación legítima. No se afirma validación semántica absoluta. F04 incluye coherencia operacional y cálculo de compras con el planificador simplificado.
- Regresión final: 2537 PASS / 126 skipped / 0 FAIL; focal final 138 PASS (incluye contrato API); TypeScript y ESLint focal PASS. Logs /tmp/cc-f01b-step-final.log, /tmp/cc-f01b-final-{tsc,lint,regression}.log. E2E conectado y prueba de proveedor real pendientes de la aceptación acumulada; evitar entornos e imágenes duplicadas por cada unidad.
- Sin cambios de migraciones, servicios, producción ni datos de staging; sin push/merge. Preservar .atl/skill-registry.md preexistente.

- Build final Next --webpack PASS (25.69 s), /tmp/cc-f01b-final-build.log.
