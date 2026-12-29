# CC01 — Presupuesto y costos incompletos

Base: fd876131c7a9d2fd3c0d3326939b371cadcef6d0

Objetivo: evitar presentar saldos y costos parciales como totales confirmados.

Alcance: presentación del presupuesto familiar, comparación de gastos por moneda y costo de recetas; aclarar el saldo orientativo del planificador. Reutilizar los cálculos existentes, sin cambios de esquema ni datos.

Aceptación: con compras sin importe o monedas distintas, el saldo queda por confirmar. Sin compras registradas se muestra el límite con su aclaración. Con gastos completos se calcula el saldo o exceso. Las recetas con precios parciales muestran subtotales y la cobertura. Se verifican pruebas enfocadas y puertas de calidad del proyecto.

Fuera de alcance: conversión de monedas, precios inventados, migraciones, despliegue y publicación.

## Cierre local

- Implementación aprobada visualmente por el propietario el 29 de diciembre de 2026.
- Commit de implementación `31218cea288d24363fd8f009f1e1c060bf9248d8`.
- Árbol de implementación `360fb6107da6f842fd48a0b3b2fa08724b7f344c`.
- TypeScript y ESLint aprobados. Compilación de la imagen local aprobada.
- Suite completa inicial con 3212 pruebas aprobadas y 152 omitidas. Cuatro pruebas nuevas del presupuesto aprobadas después. La puerta nativa volvió a ejecutar la suite y terminó en TEST_PASS.
- Revisión visual en local con 78 registros sin importe. El saldo muestra «Por confirmar».
- Imagen local `cocinacore-cc01:31218ce` saludable. Se conservó la configuración anterior para reversión.
- Los importes históricos ausentes siguen pendientes de registrar. No se realizó conversión de monedas.
- Staging y producción permanecen sin cambios. La integración y publicación requieren autorización separada.
