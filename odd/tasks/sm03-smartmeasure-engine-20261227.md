# SM03 — Motor de conversión SmartMeasure

Estado candidato local. Base 5e876e974955811f581b0f6177834d4cde0b7f19.
Rama feat/sm03-smartmeasure-20261227.

## Objetivo

Convertir cantidades de masa y volumen de forma determinista. Estimar gramos a partir de una porción USDA seleccionada explícitamente y realizar la conversión inversa conservando su procedencia.

## Alcance

- Motor y pruebas en frontend/src/lib/smartmeasure.
- Reutilizar las cantidades racionales del módulo de inventario.
- Perfiles de cocina explícitos para cucharas y tazas. Documentar sus volúmenes nominales.
- Conservar preparación y tamaño. Rechazar datos ausentes o incompatibles.

## Aceptación

- Masa y volumen convierten sin pérdida de precisión interna.
- Las estimaciones conservan el identificador del alimento y de la porción.
- Las conversiones inversas usan la misma referencia.
- No se infieren equivalencias entre estados, tamaños ni utensilios de distinta clase.
- Entradas inválidas, ambiguas o sin referencia producen un resultado explícito.
- Pruebas de fracciones, decimales, cero, perfiles y casos inválidos.
- Tipos, lint, pruebas completas y compilación aprobados.

## Exclusiones

Sin interfaz, rutas, cambios de base de datos, llamadas a IA ni despliegue. Las cucharadas colmadas o redondeadas requieren datos específicos en SM05. No se alteran cantidades persistidas.

## Fuentes de unidades

NIST Metric Kitchen presenta equivalencias domésticas aproximadas de 15 mL por cucharada, 5 mL por cucharadita y 240 mL por taza. El perfil de referencia del catálogo USDA se interpreta con esas convenciones nominales. Los perfiles adicionales declaran sus propios volúmenes. Una cuchara doméstica real puede variar.

https://www.nist.gov/pml/owm/metric-si/metric-kitchen/metric-kitchen-cooking-measurement-equivalencies

Referencia australiana de medidas domésticas de cocina
https://www.health.gov.au/sites/default/files/documents/2020/10/cooking-for-children-book-get-up-and-grow-cooking-for-children-book.pdf

## Revisión

Pendiente de pruebas y revisión del cambio exacto.

## Perfiles nominales

| Perfil | Taza | Cucharada | Cucharadita |
| --- | --- | --- | --- |
| us-kitchen | 240 mL | 15 mL | 5 mL |
| metric-kitchen | 250 mL | 15 mL | 5 mL |
| australian-kitchen | 250 mL | 20 mL | 5 mL |

El perfil estadounidense usa la aproximación culinaria NIST. El perfil métrico es una convención explícita de CocinaCore. El catálogo USDA se interpreta con el perfil us-kitchen. Los utensilios físicos pueden variar. El perfil elegido se conserva en el resultado.

## Evidencia local

- Pruebas específicas aprobadas, con conversiones de ida y vuelta de las 653 porciones USDA.
- TypeScript, ESLint y compilación Next.js aprobados.
- Revisión del cambio exacto centrada en unidades, precisión racional, referencia, preparación, tamaño, entradas inválidas y ausencia de cambios en persistencia o permisos.
- Las medidas con llenado explícito quedan sin estimación hasta disponer de evidencia específica. No se realizan conversiones entre alimentos o estados.
- El motor aún no tiene interfaz ni integración con recetas. SM04 y las fases posteriores siguen pendientes.

## Cierre del candidato local

- Commit de implementación 7e67917ff536216f51e741056cb66a28e98b9282.
- Árbol de implementación 5eee6bce6dafc4a9686a2ec35878bbec5b0278f5.
- Hook nativo Vitest completo aprobado con TEST_PASS.
- Sin publicación en GitHub, staging o producción.
