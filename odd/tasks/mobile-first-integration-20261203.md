# Integración Mobile First — CocinaCore
Base: 745b48d01b34131122c48e7ea7b7d9ee37223217
Rama: feat/cc-home-mobile-first-20261203
Alcance aprobado: diseños de hogar revisados el 3 de diciembre; mantener servicios reales, contratos, permisos, protección de datos y precisión. Una rama; sin imágenes Docker intermedias.
## Unidad I1/I2 — navegación, Inicio, Asistente y recetario
- Mantener shell y tokens existentes. Usar etiquetas Mi recetario/Mi despensa y márgenes seguros para barra inferior.
- Inicio: saludo compacto, acción Hoy prioritaria con momento sugerido y POST solo bajo acción explícita; accesos rápidos y consultas reales; no inventar actividad ni quitar avisos de seguridad.
- Asistente: intención explícita, nombre accesible antes de generar, comensales editables y modo existente; mantener handoff Today, restricciones y revisión/importación. No enviar un tiempo no admitido por el contrato.
- Recetario: búsqueda sin distinción de acentos, orden, lista/cuadrícula, mostrar más, acciones de preparación y planificación cargadas bajo demanda; conservar editor, paginación remota y seguridad de sesiones.
- Exclusiones: API, schema, migraciones, nuevas dependencias, fixtures de prototipo y despliegue. Tiempo individual, autocompletar despensa y otros cambios de contrato se evalúan por separado.
- Aceptación: conservar rutas, etiquetas accesibles, solicitudes existentes, valores de handoff; no iniciar generación ni consultas de sesión por mostrar tarjetas; no ocultar recetas tras filtros; validar tests focales, TypeScript, lint, build y regresión; pruebas E2E aisladas antes de entrega.
## Unidades siguientes
I3 clasificación/agrupación exacta de despensa; I4 biblioteca; I5 agenda y compras; I6-I9 flujos, pruebas, entrega y limpieza. No considerar cerradas por las vistas previas.

## I3 — despensa y categorías compartidas
16 categorías domésticas, compatibilidad de categorías históricas, agrupación visual por nombre exacto normalizado, cálculo exacto por unidades compatibles, exclusión de vencidos y cantidades desconocidas. No migración masiva ni modificación de lotes. Preservar controles de edición, revisión, concurrencia y precio. Categorías contraídas cuando hay muchos lotes y abiertas en despensas pequeñas. Aceptación: pruebas focales, regresión, TypeScript y lint; build y E2E antes de entrega.

## I4 — Biblioteca
Separar biblioteca privada y catálogo global en pestañas; búsqueda de título/autor/región, filtro de estado y paginación visual. Mantener consulta autenticada con alcance del hogar, cuota y permisos de eliminación. Enviar al cliente únicamente metadatos públicos de catálogo y metadatos privados autorizados, nunca rutas de almacenamiento ni identificadores de otros usuarios. Carga PDF primero archivo, sugerencia de título, progreso real y mensajes actuales; mantener validaciones y contrato existentes. El acceso al asistente selecciona libros como fuente general, no un libro concreto. Sin lector PDF, nuevas dependencias, migraciones o cambios en almacenamiento. Aceptación: pruebas de permisos y DTO, filtros, carga y regresión; E2E integral antes del despliegue.

## I5 — Planificador y compras
- Agenda por semana y día seleccionado; acceso a los detalles reales sin replicar cálculos ni acciones. Mantener intercambios, restricciones, confirmación de agenda y cantidades, consumo y proyección existentes.
- Comensales +/- y controles táctiles. No inventar tiempos ni faltantes. Si generar falla, ofrecer consultar el menú guardado, sin afirmar que se conservó una propuesta no confirmada.
- Compras: búsqueda/categorías, cantidades necesarias y sugeridas, selección temporal separada de compras persistidas y de registros ingresados a inventario. Mantener modo detallado para correcciones, transferencias individuales y registros de origen. Confirmación existente por lote, bloqueo y recarga ante fallo parcial.
- Precio real: no persistir desde la interfaz sin contrato transaccional. Conservar presupuesto de referencia y declarar que no se registra precio pagado. Ampliación del contrato se tratará en I6.
- Sin migraciones, dependencias nuevas ni Docker. Pruebas unitarias, TypeScript/lint; aceptación E2E acumulada en I7.

## I6 — integración funcional (compras y asistente)
- Compra consolidada: precio total pagado opcional, moneda explícita, importe exacto de hasta 8 enteros y 2 decimales. Contrato compatible si no se informa. No sumar monedas ni inferir gastos desconocidos.
- Reutilizar movimiento de compra existente (auditoría sin UPDATE/DELETE de runtime y retención 023): notes con prefijo versionado shopping_purchase_v1 y JSON validado, nunca devolver notes sin procesar. Guardar referencia de precio del lote en la misma transacción. Leer cantidad histórica del único movimiento purchase/shopping_list del mismo lote/tenant/usuario; si falta o es ambiguo, dato no confirmado. No usar stock actual como recibo. Un solo importe por transferencia física aunque haya varios orígenes. Sin migración. No constituye contabilidad por período, no reconstruye precios antiguos.
- Preferencia temporal de receta individual: perfil por defecto, 5–240 minutos o sin límite explícito; instrucción orientativa de generación, no garantía, nunca sustituye restricciones duras. Separar cache por intención temporal.
- Pruebas unitarias y revisión SQL/RLS en ejecución aislada, E2E conectado para verificar recibo tras modificación de stock y precio; E2E de UI de moneda/importe. No ejecutar modificaciones de prueba contra aplicación original.
- Pendientes de I6/I7: selector/autocompletado real de despensa en asistente, comprobar handoffs reales, E2E completo, build y pruebas de integración PostgreSQL. No considerar aceptación total por unit tests.

### I6 — selector de ingredientes conectado
- Se añadió PantryIngredientPicker sobre GET /api/inventory, consulta bajo demanda y cancelación al cerrar. Selección de nombres sobre el formulario existente, sin nueva mutación. Búsqueda, límite de 30, agrupación exacta de lotes, exclusión de vencidos/agotados/fecha inválida y advertencia de cantidades o fechas por revisar. Entrada manual y fuente PDF permanecen operativas.
- Pruebas focales 11/11, ESLint, TypeScript y diff check aprobados. E2E nuevo para selección y payload sin escrituras.
- Primera preparación de pruebas falló por readiness TCP; segunda verificó ledger 001–027, compiló y llegó a setup de Playwright, que requirió identidad ficticia. Se corrigió la configuración local desechable. No hay cambios en Docker de la aplicación original.
- Regresión acumulada: 2429 PASS / 0 FAIL / 123 skipped. Build standalone y arranque aislado aprobados; ledger completo 27/27. Primera ejecución crítica 5/6; el escenario 150 lotes falló en localizar el filtro de vencimiento, tras pasar la comprobación de agrupación/categoría. Se añadió aria-label explícita, lint PASS y se repitieron los seis casos sobre el candidato corregido: 6/6 PASS (Inicio, 150 lotes, agenda 30 días, selector despensa, recibo real inmutable después de editar stock/precio, supermercado multimoneda). Evidencia /private/tmp/cc-mobile-i7-final-six.log. I6 implementada y comprobación crítica aprobada; I7 no cerrada: E2E completo, integraciones DB omitidas y revisión de seguridad/aceptación integral pendientes.

## I7/I8 — evidencia de cierre local 2026-12-04
- Playwright aislado: 107 PASS, 0 FAIL, 3 skipped (owner platform). Corrección: middleware trasladado a src sin modificar reglas, prueba 401, texto CocinaCore y puerto proveedor. Ledger 27/27. Log /private/tmp/cc-mobile-i7-corrected-20261204.log.
- PostgreSQL real aislado, roles restringidos y ledger 27/27: 40/40 en siete suites (inventario, transferencias, planes/historial/compras, perfil, identidad, invitaciones y bootstrap). Contrato histórico 020 y retención 023 comprobados sin modificar migraciones. Log /private/tmp/cc-i7-current-db-corrected-20261204.log. Los harness históricos fallan en preparación; no se consideran aprobados.
- Vitest 2429 PASS, 0 FAIL, 123 skipped por gates de integración; TypeScript y ESLint completos PASS tras retirar ocho previews y dos configs temporales, archivados fuera del repo. Contratos dockerignore, standalone context, CI E2E y hosted Today PASS.
- Revisión local: DTO biblioteca no expone paths ni IDs de uploader, precio validado y persistido en transacción existente, caché separada por preferencia temporal, RLS y retención verificadas. Sin migraciones nuevas ni despliegue. Quedan CI, revisión exacta del candidato y aceptación final, incluyendo límites de las suites omitidas.
