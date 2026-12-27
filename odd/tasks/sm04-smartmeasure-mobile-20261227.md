# SM04 — Interfaz móvil de SmartMeasure

## Alcance

Base dbd93f4e0e2fbe70338164334197603b32ad96d3. Rama feat/sm04-smartmeasure-20261227.

Crear una calculadora móvil de consulta en CocinaCore usando el motor SM03 y el catálogo aprobado. Se accede desde la navegación del hogar. Se permite buscar un alimento, elegir su porción de referencia y unidad, seleccionar el perfil culinario y convertir en ambos sentidos.

## Archivos y responsabilidades

- frontend/src/app/recipes/smartmeasure: página, calculadora y pruebas.
- frontend/src/app/components/household-nav.ts y su prueba: destino y selección de navegación.
- frontend/src/app/components/HouseholdShell.tsx: icono del destino.

## Aceptación

- La interfaz se adapta a pantallas pequeñas y funciona con teclado y etiquetas accesibles.
- La búsqueda admite tildes y requiere seleccionar el alimento y una referencia explícita.
- Las unidades disponibles corresponden a la porción. Los perfiles declaran el volumen nominal.
- El resultado identifica la estimación, el alimento, la porción y su fuente.
- Cantidades inválidas y referencias ausentes no producen estimaciones.
- La conversión inversa conserva la referencia y los cambios se recalculan.
- Pruebas focalizadas y completas, tipos, lint, compilación y revisión del cambio exacto.

## Exclusiones

Sin cambios de base de datos, datos de recetas, llamadas a IA, dependencias ni despliegues. Las medidas colmadas o redondeadas quedan para SM05.

## Evidencia local

- Pruebas focalizadas de presentación, motor y navegación aprobadas.
- Navegador Chromium a 390 × 844 en un entorno local aislado. Se comprobaron búsqueda, conversión en ambos sentidos, perfil australiano, fracciones, entrada inválida, ausencia de resultados y ancho sin desbordamiento.
- Las etiquetas de los selectores están asociadas explícitamente a sus controles.
- La compilación incluye /recipes/smartmeasure. El acceso conserva la autenticación habitual del hogar.
- TypeScript, ESLint, compilación y la suite completa se verifican antes del cierre mediante los controles del proyecto.
