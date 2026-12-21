# L03 — aceptación integral local

Objetivo: probar el flujo L03.1–L03.4 catálogo → filtros → selección exacta → RAG → historial. Candidato de aplicación 3fc083c891c3a76a485228756c97758cab004bac.

Alcance: prueba E2E y evidencia únicamente; bases PostgreSQL/Redis desechables con migraciones 001–036; proveedor IA simulado y SMTP local. Prohibidos producción, staging, push, costos de IA y cambios a libros reales.

Criterios: nueve ilustraciones y recuentos de regiones superpuestas; intersección país/especialidad sin duplicados; selección de uno y varios libros; rechazo cerrado de selección inválida/privada/incompleta o sin contexto; solo fragmentos de los libros seleccionados, títulos autorizados y páginas deduplicadas en historial; caché sin segunda generación; sin desbordamiento móvil. Regresión de búsquedas, historial y contratos.

Estado: aceptación técnica local completada y aprobada por el propietario. Cierre de evidencia para la entrega por PR; staging y producción siguen sujetos a sus propios controles.

## Evidencia
- Candidato funcional validado: 3fc083c891c3a76a485228756c97758cab004bac, sin cambios de código de aplicación en este cierre.
- E2E final: 9/9 Chromium, salida 0 y PASS L03 ACCEPTANCE E2E. Nuevo caso de catálogo y ocho regresiones conectadas/de historial. Ledger desechable 001–036 completo; PostgreSQL/Redis reales, proveedor simulado, SMTP de captura local. Casos de selección individual y múltiple, contexto autorizado, exclusión de otras fuentes, rechazo 400/422, páginas únicas, cache hit, historial móvil e importación.
- Se corrigieron únicamente selectores de Playwright y aislamiento del usuario de la prueba; el 429 de una corrida previa confirmó que el límite real de generación funciona. No se cambió ni debilitó dicha protección. Última corrida sin errores.
- ESLint completo OK en la aceptación y ESLint del spec final OK. La compilación standalone del candidato fue exitosa en el entorno E2E. El candidato funcional ya pasó 3124 tests de Vitest (139 omitidos condicionados al entorno) durante L03.4, además de TypeScript y ESLint.
- Servicio local saludable; ledger 36, 1 libro global, 1 PDF, 308 fragmentos, 3 hogares y 3 clientes, 1 administrador de plataforma, 0 clasificaciones explícitas antes/después de la comprobación. No se usó OpenAI real ni correo real; no se tocó staging o producción durante la aceptación local.
- Se añade el spec de regresión al repositorio, sin migraciones, cambios de aplicación o archivos temporales generados. El gate nativo verifica nuevamente Vitest para admisión del commit. Propietario aprobó el cierre y el tránsito controlado a GitHub/staging, sin saltar CI ni los controles de release. No se inicia L04 en este cierre.
