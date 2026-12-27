# SM05 — Cucharas rasas, redondeadas y colmadas

## Alcance

Base c59a1f55f1b4adfce88192d163a3cbdffea5a84e. Rama feat/sm05-smartmeasure-20261227.
El propietario aprobó visualmente SM04 en staging. Producción permanece fuera del alcance.

Añadir una modalidad de cucharas con llenado a SmartMeasure. Utilizar referencias publicadas específicas cuando existan y permitir una referencia personal explícita cuando falten. Convertir cantidad de cucharas a gramos y viceversa.

## Evidencia y límites

- NEFF Cookery Book 2015, página impresa 17, tabla de medidas de cuchara. Publica pesos orientativos para harina, azúcar, mantequilla, miel y sal con cucharas rasas y colmadas. El documento no especifica el volumen de la cuchara ni el método de pesaje. La aplicación identifica la fuente y no equipara estas cucharas con 15 o 20 ml.
- https://media3.neff-international.com/Documents/MCDOC02046151_Neff_Cookery_Book_2015.pdf#page=19
- ProPAN, segunda edición, anexo de pesos de muestra, describe medidas locales de una investigación en Bolivia. Confirma que el utensilio y el contexto importan. No se trasladan sus cucharas de sopa a una cucharada normalizada.
- https://www3.paho.org/hq/dmdocuments/2013/Propan2-Eng.pdf#page=118
- La receta de NESCAFÉ Nueva Zelanda indica una cucharadita redondeada para su café instantáneo Gold. La referencia se limita a ese producto y a esa cuchara.
- https://www.nescafe.com/nz/recipes/cappuccino-recipe
- El resumen de Lockwood y colaboradores describe variación entre observadores y cucharas. La evidencia consultada no aporta una tabla general aplicable de medidas redondeadas por ingrediente.
- https://files.eric.ed.gov/fulltext/ED218000.pdf#page=155

Las referencias publicadas son orientativas y no tienen intervalos de confianza disponibles. Para combinaciones y alimentos sin referencia se solicita un peso propio por cuchara. No se inventan factores universales ni equivalencias de volumen. El valor personal es temporal y queda ligado al alimento, tipo de cuchara y llenado elegidos.

## Archivos y aceptación

- Motor y pruebas en frontend/src/lib/smartmeasure para referencias de cucharas.
- Interfaz y pruebas en frontend/src/app/recipes/smartmeasure.
- Conservar la calculadora estándar de SM04.
- Mostrar procedencia, estado del llenado y limitaciones.
- Rechazar datos inválidos y referencias ausentes. Probar ida y vuelta, cero, fracciones y cambios de selección.
- Validar TypeScript, ESLint, Vitest completo, compilación y navegador móvil. Revisar el diff exacto.

## Exclusiones

Sin migraciones, persistencia, IA, cambios de permisos ni despliegues. Recetas y despensa quedan para SM06 y SM07.

## Verificación local

- Chromium a 390 × 844 comprobó medidas rasas, colmadas y redondeadas, referencia personal, conversión inversa, cambio de cuchara, fuente del café y entrada inválida. Sin desbordamiento horizontal.
- Pruebas focalizadas, TypeScript, ESLint y compilación Next.js aprobados.
- Se revisó el cambio exacto para evitar equivalencias de volumen no documentadas y reutilización de referencias personales al cambiar la selección.
- La suite completa se ejecuta mediante el hook nativo antes del commit.
