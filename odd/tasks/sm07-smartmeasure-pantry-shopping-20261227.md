# SM07 — SmartMeasure en despensa, compras y presupuesto

## Alcance

Base f004a82bf036fd50e724629a0520b847f43a8d5f. El propietario aprobó SM06 en staging.
Agregar ayuda opcional para estimar gramos desde medidas de volumen explícitas en la edición de despensa y la lista de compras. En presupuesto, ofrecer una consulta orientativa por ingrediente con precio por kilogramo y moneda ingresados por el usuario.

## Criterios

- Usar el motor y las referencias USDA existentes. El usuario selecciona alimento, porción y perfil.
- Mostrar la fuente y conservar las cantidades originales de despensa y compras.
- No estimar cuando la unidad o cantidad sea ambigua. No asumir un precio, moneda o equivalencia por nombre.
- Calcular costo con la base de gramos sin redondeos intermedios. La consulta no registra gastos ni cambia límites.
- Cargar el catálogo al abrir la ayuda. No añadir migraciones, permisos, llamadas a IA ni cambios en sincronización.

## Validación

Pruebas unitarias del cálculo de costo, pruebas existentes, tipos, lint, compilación y revisión visual móvil antes de solicitar aprobación.

## Evidencia local

- Pruebas focalizadas de costo y controles aprobadas, TypeScript, ESLint y compilación Next.js aprobados.
- Chromium a 390 × 844 con componentes reales y datos de ejemplo verificó referencia USDA, cantidad editable, costo por moneda, compras y presupuesto. Sin errores de página ni desbordamiento horizontal.
- La prueba de ejemplo cambió el costo de ARS 450 a ARS 900 al duplicar la cantidad. No se guardaron gastos ni se modificó la despensa.
- La suite completa se ejecuta mediante el hook nativo antes del commit.
