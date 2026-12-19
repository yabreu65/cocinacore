# Consumo de OpenAI por usuario de CocinaCore — investigación y diseño pendiente

Revisión 2026-12-17. El panel de propietario ya consulta consumo y costos oficiales de OpenAI agregados por proyecto y modelo. Las llamadas de generación registran algunos contadores en logs, pero no existe un registro completo y atribuible a cada usuario de CocinaCore; los embeddings actualmente devuelven vectores sin persistir sus contadores. Por ello no es posible presentar cifras históricas individuales confiables con los datos actuales.

La API oficial admite agrupar uso y costos por proyecto, usuario de OpenAI o clave. Cuando la aplicación comparte una identidad o clave para sus clientes, esa agrupación no separa automáticamente a cada familia de CocinaCore. Mantener el reporte oficial del proyecto como referencia y construir un registro interno para asociar cada llamada al usuario y familia autenticados, sin guardar prompts ni respuestas. Las fuentes consultadas:
- https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/completions/
- https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs
- https://developers.openai.com/api/docs/guides/api-keys

Diseño por completar: inventariar todos los llamados cobrables incluidos embeddings, visión, reintentos y procesos automáticos; capturar tokens y uso real devuelto por proveedor, identificador de operación y modelo efectivo; registrar cuándo un uso no pudo atribuirse o su respuesta no trajo métricas; no estimar gastos faltantes como cero. Manejar fallos y cancelaciones que puedan cobrarse sin una respuesta observada, duplicados, caché, tarifas versionadas y costes de servicios diferentes por separado. La vista solo para superadministrador debe distinguir el costo estimado interno por usuario de la facturación oficial agregada y mostrar cobertura/diferencias, sin prometer conciliación exacta. Retención, acceso y borrado deben respetar las reglas del producto. No mostrar ni distribuir la clave administrativa a clientes. Diseñar la migración y pruebas RLS antes de implementar. No hay implementación ni despliegue todavía.

## 06.1 — Inventario confirmado en código
Generación central: frontend/src/lib/ai/openai-generation.ts (Responses API).
Consumidores directos: escaneo de alimentos y facturas, profesor de cocina,
plan semanal, sugerencia de inventario, generación de recetas, menú de hoy,
revisión de cantidades, sustitución y menú de reuniones.
Embeddings: frontend/src/services/openai-embeddings.ts; consumidores:
RAG de recetas, API de embeddings y PDF privados.
Consultas administrativas de uso/costos y salud de modelos quedan fuera del
ledger de inferencia. Registrar cada intento de transporte antes de validar
contenido, incluidos resultados incompletos o rechazados con métricas.
No atribuir a usuarios por texto del prompt ni por datos enviados por cliente.
Pendiente: comprobar contexto autenticado de todos los consumidores, trabajos
automáticos y contratos de acceso antes de activar persistencia.

## Aceptación de diseño 06
Migración propuesta 034 después de 033. Ledger append-only con identidad
de operación, familia/usuario nullable para operaciones no atribuibles,
modelo solicitado y efectivo, endpoint, resultado, tokens de entrada,
caché y salida nullable, fecha y versión de tarifa. Separar costos oficiales
de estimaciones; no asumir tarifa de modelo desconocido. Acceso de lectura
exclusivo del propietario de plataforma y escritura mínima del runtime.
No persistir contenido, credenciales ni imágenes. Alertas inicialmente
informativas, sin bloqueo automático de generación.
