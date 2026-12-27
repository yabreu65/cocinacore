# SM01 — Investigación de SmartMeasure

Fecha 2026-12-27
Estado pendiente de aprobación del propietario
Base Git 8abc5656693b40706ba1ec465b12497022012135

## Objetivo y alcance

Diseñar un motor determinista de medidas culinarias para CocinaCore que estime gramos a partir de medidas de volumen o unidades cuando exista evidencia aplicable. Debe funcionar sin conexión y sin llamadas a modelos de IA. SM01 documenta la investigación y el diseño. No incorpora código de aplicación, datos masivos, migraciones ni cambios de infraestructura.

Criterios de aceptación

- Identificar fuentes, licencias, limitaciones y método para seleccionar equivalencias.
- Verificar ejemplos con unidades explícitas y documentar diferencias entre fuentes.
- Definir el modelo de datos, los casos sin evidencia y las pruebas de las fases posteriores.
- Obtener aprobación del propietario antes de iniciar SM02.

## Fuentes y derechos

| Fuente | Utilidad | Condiciones y límites |
| --- | --- | --- |
| USDA FoodData Central, Foundation Foods | Identificadores de alimentos y porciones con pesos en gramos cuando están disponibles. | Datos de dominio público CC0. Atribuir a USDA y conservar versión e identificador. Las porciones no cubren todas las combinaciones de utensilio y estado. |
| FAO/INFOODS Density Database v2, 2012 | Referencia de densidad y densidad aparente, con variación según alimento y preparación. | La publicación reserva derechos y contempla restricciones para usos comerciales. Usar para investigación hasta obtener permiso aplicable. No importar masivamente. |
| FSANZ AUSNUT 2011–13 y documentación AUSNUT 2023 | Porciones y métodos de medición australianos. Algunas medidas son estimadas o imputadas. | Verificar licencia y excepciones por edición antes de incorporar datos. AUSNUT 2011–13 declara CC BY 3.0 Australia con atribución y excepciones. No asumir que la edición 2023 comparte esas condiciones. |
| Health Canada, Canadian Nutrient File 2015 | Factores de conversión específicos por alimento. | Referencia complementaria. Licencia de reutilización pendiente de verificar. |
| King Arthur Baking, Ingredient Weight Chart | Comparación culinaria de pesos por taza y cuchara. | Fuente práctica de contraste. No se ha verificado permiso para redistribuir su tabla en un producto comercial. No importar como catálogo. |
| NIST, Metric Kitchen | Convenciones aproximadas para medidas de cocina. | Sirve para definir perfiles explícitos. Una medida doméstica real puede diferir del volumen nominal. |

Enlaces consultados

- https://fdc.nal.usda.gov/
- https://fdc.nal.usda.gov/Foundation_Foods_Documentation/
- https://fdc.nal.usda.gov/download-datasets/
- https://www.fao.org/fileadmin/templates/food_composition/documents/density_DB_v2_0_01.pdf
- https://www.foodstandards.gov.au/science-data/monitoringnutrients/ausnut/disclaimer
- https://www.foodstandards.gov.au/science-data/monitoringnutrients/afcd/datauserlicenceagreement
- https://www.foodstandards.gov.au/sites/default/files/2026-12/AUSNUT%202023%20-%20About%20the%20food%20measures.pdf
- https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/nutrient-data/canadian-nutrient-file-compilation-canadian-food-composition-data-database-structure.html
- https://www.kingarthurbaking.com/learn/ingredient-weight-chart
- https://www.nist.gov/pml/owm/metric-si/metric-kitchen/metric-kitchen-cooking-measurement-equivalencies
- https://www.nist.gov/pml/owm/metric-si/unit-conversion/approximate-conversions-us-customary-measures-metric

## Hallazgos y ejemplos

Un volumen no determina un peso sin conocer el ingrediente y su estado. Densidad del material y densidad aparente del alimento suelto son conceptos diferentes. Para sal, por ejemplo, usar la densidad del cristal sobreestimaría el peso de una cucharada con espacios entre granos.

Se adopta como ejemplo la convención de cocina de 15 mL por cucharada rasa y 240 mL por taza. Una cucharada y media equivale a 22,5 mL. Las cifras siguientes son cálculos ilustrativos de una tabla culinaria y no constituyen valores universales ni datos aprobados para producción.

| Ingrediente de referencia | Base de cálculo | Estimación para 22,5 mL |
| --- | --- | --- |
| Harina común de trigo | 120 g por taza de 240 mL | 11,25 g |
| Azúcar blanca granulada | 198 g por taza de 240 mL | 18,56 g |
| Aceite de oliva | 50 g por cuarto de taza de 240 mL | 18,75 g |
| Miel | 21 g por cucharada de 15 mL | 31,5 g |
| Sal de mesa | 18 g por cucharada de 15 mL | 27 g |

La sal de la tabla no se identifica necesariamente como sal fina. La harina puede variar según tamizado, compactación y método de llenado. El aceite del ejemplo da 18,75 g y no los 20,25 g propuestos inicialmente. La base de 0,67 g/mL para una entrada de harina blanca de FAO produciría unos 15,1 g. Esa diferencia exige revisar métodos y equivalencia del alimento antes de seleccionar un valor.

Una cucharada australiana puede representar 20 mL. El volumen de una cuchara de cubiertos es variable. El usuario podrá elegir un perfil de medidas o introducir el volumen conocido. No se asignará precisión de laboratorio a una estimación doméstica.

## Diseño propuesto

### Registro de equivalencias

Cada registro incluirá el identificador canónico del ingrediente, estado físico y preparación, unidad de origen, cantidad de origen, gramos de referencia, volumen si está documentado, utensilio y tipo de llenado cuando corresponda. Se conservarán fuente, identificador externo, versión, licencia, fecha y método de medición o estimación. Registrar dispersión o rango solo cuando la fuente o las mediciones lo aporten.

Los estados incluyen diferencias relevantes como crudo, cocido, picado o rallado. No se convertirán estados entre sí sin un rendimiento medido y aplicable. Las unidades por pieza se resuelven con un peso específico por pieza y tamaño cuando exista evidencia.

Priorizar datos específicos, trazables y licenciados. USDA es la primera fuente candidata. FSANZ podrá complementar con revisión de licencia y atribución. Ante fuentes discordantes, conservar la procedencia y seleccionar por coincidencia de estado y método. Si faltan datos compatibles, mostrar que no hay estimación disponible y permitir ingresar gramos manualmente. No usar una densidad genérica inventada.

### Cálculo

Para una medida con volumen V en mL y densidad aparente rho en g/mL, masa estimada m = V × rho. La conversión inversa es V = m / rho cuando rho es positiva y el registro admite la operación. También puede escalarse una porción documentada por proporcionalidad. Separar las conversiones exactas de unidades de las estimaciones basadas en alimentos.

Validar cantidades finitas y no negativas, fracciones y separadores decimales locales. Tratar cero de forma coherente, sin dividir por cero. Conservar precisión interna y redondear al presentar. No encadenar redondeos al recalcular porciones. Si el dato no tiene rango validado, mostrar la etiqueta de estimación sin inventar un intervalo.

Las cucharadas rasas, redondeadas y colmadas requieren observaciones específicas por ingrediente y método. Evitar multiplicadores universales. La ausencia de datos para una medida colmada debe ofrecer entrada manual o una medida rasa respaldada.

### Integración

Mantener la cantidad y unidad originales de recetas, inventario y compras. La estimación en gramos será un dato derivado con fuente y versión. Solicitar confirmación antes de sustituir cantidades persistidas. Un cambio de catálogo no debe modificar recetas existentes de forma silenciosa.

Reutilizar los mecanismos de cantidades y compras sin conexión existentes en frontend/src/lib/inventory/exact-quantity.ts, quantity-normalization.ts y offline-shopping.ts. Revisar su contrato antes de integrar. Mantener el catálogo versionado disponible sin conexión, con separación de datos por hogar y sin enviar datos personales a proveedores externos. Aplicar el estilo Bistro y priorizar el teléfono.

En EditorialCore, presentar el cálculo como ayuda editorial y conservar la receta de origen. En recetas delicadas, como panadería, recomendar balanza cuando la precisión sea importante. No inferir alérgenos o aptitud clínica a partir de una equivalencia.

## Cobertura y verificación

SM02 buscará unos 500 ingredientes distintos. Este número es una meta de cobertura, aún sin verificar. Un ingrediente puede requerir varias filas de estado y medida. El informe de importación deberá contar coincidencias únicas, descartes y causas. Si no se alcanza la meta con datos trazables y autorizados, publicar la cobertura real y proponer mediciones propias.

Protocolo propuesto para completar faltantes

1. Identificar alimento, estado, utensilio y volumen nominal.
2. Usar una balanza verificada y tarar el recipiente.
3. Realizar al menos cinco llenados independientes por combinación, registrando masa y método.
4. Calcular media y dispersión observada, conservar las mediciones y documentar fecha y responsable.
5. Revisar resultados atípicos y aprobar el registro antes de publicarlo.

Pruebas previstas

- Exactitud de conversiones de unidades y cálculo de porciones, fracciones, decimales y perfiles de 15 y 20 mL.
- Estados incompatibles, valores negativos o no finitos, ausencia de datos, cero y conversiones inversas.
- Redondeo de presentación, repetibilidad y trazabilidad de la fuente.
- Conservación de cantidades originales y confirmación al guardar cambios.
- Aislamiento entre hogares, validación de entradas y comportamiento sin conexión y tras sincronizar.
- Pruebas unitarias, integración y navegador móvil para recetas, despensa, compras y flujo editorial.

## Secuencia propuesta

| Fase | Entregable |
| --- | --- |
| SM01 | Investigación y diseño para aprobación. |
| SM02 | Catálogo trazable y evaluación de cobertura de unos 500 ingredientes. |
| SM03 | Motor determinista de conversión y pruebas. |
| SM04 | Interfaz móvil con unidades, estimación y procedencia. |
| SM05 | Medidas rasas, redondeadas y colmadas con evidencia específica. |
| SM06 | Recetas y ajuste de porciones. |
| SM07 | Despensa, presupuesto y compras. |
| SM08 | Integración editorial. |
| SM09 | Uso sin conexión y sincronización. |
| SM10 | Validación científica, funcional y de seguridad. |
| SM11 | Evaluación futura de balanzas Bluetooth. |

Cada entrega de aplicación se trabajará en local, con pruebas y revisión antes de integrar en GitHub y validar en staging. El paso a producción requiere respaldo, revisión de migraciones si las hubiera y autorización del propietario. SM11 queda como evaluación futura.

## Revisión y límites

Se revisaron manualmente las fórmulas, las unidades, los ejemplos y las condiciones de las fuentes. La cobertura de 500 ingredientes y los derechos de ediciones adicionales siguen pendientes. No se ejecutó una revisión independiente con Gentle Shell porque su interfaz de terminal falló en la conexión remota. La revisión independiente de cada entrega deberá resolverse antes de integrar.

No se desplegó ni se modificó producción. No se efectuaron llamadas a modelos de pago. La aprobación de SM01 habilita el inicio de SM02.
