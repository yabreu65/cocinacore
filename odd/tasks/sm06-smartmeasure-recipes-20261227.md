# SM06 — SmartMeasure en recetas y porciones

## Alcance

Base 9cfa8021b841bded065a3799cb33b1c09a06d793. Rama feat/sm06-smartmeasure-20261227.
El propietario aprobó SM05 en staging.

Integrar la estimación opcional de gramos en el detalle de recetas. Usar el ajuste de porciones existente y mantener la cantidad y unidad originales. El usuario elige explícitamente el alimento, su porción USDA y el perfil de medida.

## Aceptación

- La estimación corresponde a las porciones actualmente seleccionadas y se recalcula sin redondeos intermedios.
- Se identifica la fuente, la preparación, la porción y el perfil utilizados.
- Las cantidades ambiguas, unidades sin soporte y porciones inválidas no producen estimaciones.
- Cambiar búsqueda o referencia invalida la selección anterior. Una referencia nunca se adivina por nombre.
- La consulta no modifica recetas, costos, inventario ni compras. No hay llamadas a IA.
- El catálogo se carga al abrir la ayuda para mantener liviano el detalle de receta.
- Pruebas focalizadas y completas, tipos, lint, compilación y navegador móvil.

## Archivos

Detalle de receta y componentes de ayuda locales. Motor de adaptación de cantidades escaladas y sus pruebas en frontend/src/lib/smartmeasure. Reutilizar el motor SM03, el catálogo SM02 y el ajuste existente.

## Exclusiones

Sin escritura o sustitución de cantidades persistidas, migraciones, permisos ni despliegues. Despensa y compras corresponden a SM07.

## Evidencia local

- Pruebas focalizadas, TypeScript, ESLint y compilación Next.js aprobados.
- Chromium a 390 × 844 con receta de ejemplo verificó ajuste de porciones, referencia explícita, cambio de perfil, invalidación al buscar y ausencia de desbordamiento.
- El detalle carga el catálogo al abrir la ayuda. La receta original permanece sin cambios.
- La suite completa se ejecuta mediante el hook nativo antes del commit.
