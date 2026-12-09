# F04 — Planificador en tres pasos
Reutilizar motor, agenda, revisión excepcional de cantidades y propuesta de compras con huella de origen. Configuración: personas, período, fecha inicial, prioridad despensa activa por defecto, cocina/restricciones adicionales opcionales. La aceptación es explícita y usa el número de comensales del menú generado, no el borrador de otro menú. No descontar stock ni registrar compras al generar o aceptar. Mantener cambios de comidas existentes; mostrar preparaciones por pasos y compras agrupadas con presentaciones comerciales sugeridas sin cambiar cantidades necesarias. No tocar staging, producción ni imágenes Docker. F05 se ocupará de la confirmación de compra real por lote y F06 del tutor independiente.

## Evidencia local
- 402/402 pruebas focales en 33 archivos; regresión 2605 aprobadas, 127 omitidas, cero fallos. TypeScript, ESLint y diff correctos.
- Fecha propuesta persistida en JSON existente, distinta de agenda confirmada; servidor verifica comensales esperados y rechaza fecha inválida. Despensa opcional en generación; cálculo posterior conserva inventario real.
- Intercambio de comidas existentes antes de aceptar, preparación por pasos y agrupación de faltantes con sugerencias de envases. No registrar compras ni consumo al generar/aceptar.
- Adaptadas las especificaciones E2E de planificador y agenda; no ejecutadas en este ciclo. Pendientes aceptación conectada, móvil y proveedor real. Cantidades comerciales editables en F05; tutor independiente en F06. Horizontes actuales 7/14 días, sin nueva migración.
- Local y staging HTTP 200; sin modificar entornos activos, sin commit ni merge.
