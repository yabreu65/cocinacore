# F03 — Despensa doméstica sencilla
Rama existente, sin modificar staging ni datos reales.
F03-A: una edición de cantidad, unidad y precio de referencia; stock mínimo opcional; una escritura atómica con revisión y auditoría, no ajustes relativos; conservar corrección de datos ambiguos, historial y precisión. Mantener controles avanzados existentes para compatibilidad durante la transición.
F03-B: retiro lógico de lotes; migración aditiva revisada y atestada, conservar FK 023 y RLS; no incluir archivados en lecturas operativas ni consumos, preservar recibos y reintentos históricos. Validación PostgreSQL real aislada requerida antes de cierre. No desactivar atestaciones.

## Evidencia
- Formulario directo con conversión compatible, cantidad absoluta, precio opcional, stock mínimo separado y revisión; conflicto obliga a recargar.
- Archivado 028 aditivo, FK 023 intacta, permisos de columna atestados; consultas operativas excluyen archivados, reintento de transferencia conserva vínculo histórico.
- Focales 71/71; regresión 2598 aprobadas, 127 omitidas, 0 fallos; TypeScript y ESLint correctos. Contratos de migración 34/34 y configuración bootstrap/CI correctos.
- PostgreSQL desechable: 28/28 migraciones y 7/7 pruebas RLS, retiro, historial, reingreso, edición y consumo idempotente. Dos intentos previos corrigieron el conteo de permisos esperado y un filtro colocado en tabla equivocada. No se alteraron migraciones históricas ni datos activos.
- Pendiente: aceptación E2E y móvil acumulada; no desplegado, sin commit ni merge.
