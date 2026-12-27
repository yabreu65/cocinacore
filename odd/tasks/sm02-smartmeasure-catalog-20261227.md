# SM02 — Catálogo de medidas SmartMeasure

Estado candidato local. SM01 aprobado por el propietario.
Base 31c1d08. Rama feat/sm02-smartmeasure-20261227.

## Objetivo

Preparar un catálogo reproducible de aproximadamente 500 alimentos de referencia con porciones trazables. Conservar el identificador USDA, la descripción original, el nombre en español, la unidad, la preparación, el tamaño y el peso de cada porción disponible.

## Alcance

- scripts/smartmeasure y frontend/src/lib/smartmeasure
- Registro de procedencia y pruebas del contrato del catálogo.
- Documentación de cobertura y límites.

## Aceptación

- Generación reproducible desde el archivo USDA fijado por SHA-256.
- 500 registros de alimentos distintos por identificador USDA y pesos positivos.
- Medidas incompatibles permanecen separadas. No inferir medidas colmadas ni equivalencias entre estados.
- Los casos sin información compatible quedan sin estimación.
- Pruebas de catálogo, tipos, lint, suite completa y compilación.

## Exclusiones

Sin rutas, cambios de base de datos, conversión automática, llamadas a IA, despliegue ni cambios en producción. Las fichas son alimentos y variantes de preparación, no 500 familias botánicas diferentes. La vinculación con ingredientes de recetas corresponde a las fases siguientes.

## Revisión

Revisar el catálogo generado, licencias, reproducibilidad, datos inválidos, duplicados y compatibilidad con la aplicación. Las referencias originales con varias porciones para una unidad se conservan con sus identificadores y cantidades. Una fase posterior deberá resolver ambigüedades explícitamente.

## Evidencia local

- Archivo fuente USDA FoodData Central SR Legacy 2018-04, publicado bajo CC0 1.0. SHA-256 b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0.
- Se seleccionaron 500 identificadores USDA y 653 porciones de 732 registros elegibles. El catálogo incluye vegetales, frutas, cereales, legumbres, lácteos, especias, grasas y una selección de carnes y pescados.
- La auditoría directa del archivo fuente confirmó identificadores, nombres originales, cantidades, unidades originales y gramos de todas las porciones seleccionadas.
- La generación reproducible pasó con el archivo fijado. Para verificarla, ejecutar python3 -B scripts/smartmeasure/build_catalog.py --archive RUTA_AL_ZIP --check. La opción --download descarga el archivo público si falta y verifica su huella antes de generar.
- Pruebas específicas, TypeScript, ESLint y compilación de Next.js aprobados en local. La compilación requirió una copia local temporal de dependencias para que Turbopack pudiera resolverlas.
- Revisión del cambio centrada en procedencia, valores positivos, unidades explícitas, identificadores duplicados, datos sin coincidencia y ausencia de cambios en rutas, permisos o persistencia.

## Límites

Los 500 registros son alimentos y variantes de preparación del catálogo USDA. No representan 500 familias de ingredientes independientes. Los nombres españoles combinan traducciones revisadas de términos y nombres específicos; conviene revisar su presentación culinaria antes de exponerlos al usuario. No hay todavía vinculación automática con ingredientes de recetas. Las porciones de una misma unidad pueden tener distintas cantidades de referencia y se conservan por separado. No se infiere el nivel de llenado de una cuchara.

SM03 deberá resolver las conversiones usando la porción y preparación apropiadas y abstenerse ante ambigüedades. No se ha desplegado a staging ni a producción.

## Cierre del candidato local

- Commit de implementación 22239015f8691bbb2417c9592cb0254d3c013764.
- Árbol de implementación 01fee3f35e6567a7fdfec4a3e870f56599b883ed.
- El hook nativo ejecutó una suite Vitest nueva y devolvió TEST_PASS.
- Compilación, pruebas específicas, tipos, lint y reproducción del catálogo aprobados sobre el candidato.
- El cierre documental se realiza en un commit posterior.
