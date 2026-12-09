# F05 — Compras compactas, móvil primero
Abrir por defecto modo supermercado; conservar lista detallada para gestión e historial. Selección explícita de productos con cantidades sugeridas; revisar y editar solo diferencias, precio opcional desplegable; confirmación conjunta con transacciones existentes por producto, parada ante resultado incierto y recarga obligatoria para evitar doble ingreso. Admitir una selección de 35 productos o más dentro de límite acotado. Clasificar palta/aguacate y lima como frutas. Presentaciones comerciales orientativas, nunca disponibilidad garantizada. Conservar validación de cantidades, autorización y trazabilidad. No tocar entornos activos ni crear imágenes.

## Evidencia local
- 185/185 pruebas focales (12 archivos), regresión 2612 aprobadas y 127 omitidas, 0 fallos. TypeScript, ESLint y build Webpack PASS.
- Selección de 35 productos probada en lógica, límite 100 probado. Especificaciones Playwright adaptadas y nueva prueba móvil de 35 productos añadida, todavía no ejecutadas.
- API y transacción por producto existentes sin cambios. No se persisten marcas antes de confirmar. Al fallo se detiene el lote y exige actualizar. No hay atomicidad global; cantidades inferiores a la necesidad y unidades ambiguas no se transfieren automáticamente.
- Corrección de categorías del planificador F04: usar detector por nombre, no categoría nula.
- Sin nuevas migraciones, imágenes, commit ni merge; staging y producción sin cambios.
