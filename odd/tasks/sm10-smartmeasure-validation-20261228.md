# SM10 — Validación científica, funcional y de seguridad

## Alcance

Base c5650590211097c025fbdbdc06fa1174e1d7fcc7. SM09 aprobado en staging.
Validar el catálogo, las conversiones, la interfaz y el aislamiento de SmartMeasure.
SM08 continúa bajo la responsabilidad de EditorialCore. SM11 queda como evaluación futura.

## Evidencia científica

- Se descargó la versión SR Legacy 2018-04 de USDA FoodData Central y se verificó su SHA-256 b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0.
- La regeneración coincide byte a byte. Una auditoría independiente de los CSV verificó los identificadores, nombres originales, categorías, cantidades, gramos, unidades y preparaciones de los 500 alimentos y 653 porciones.
- La tabla de cucharas de NEFF Cookery Book 2015, página impresa 17, se contrastó directamente con el PDF del fabricante. SHA-256 del PDF consultado 3d91225f0e5857885a2c7239c7516137da751bfabeef05ab49bbb5a3e2a02844. La referencia NESCAFÉ Gold de cucharadita redondeada se contrastó con la receta oficial.
- Las pruebas comparan fracciones exactas del motor con cálculos independientes para cada porción, en ambos sentidos y con los tres perfiles.
- Los volúmenes de cocina son convenciones nominales. La taza estadounidense de 240 ml es un valor redondeado para cocina. Los pesos publicados son estimaciones y no garantizan el peso de un utensilio real. NEFF no indica el volumen de sus cucharas y no se transforma su tabla en densidades. No se inventan intervalos de confianza.

Fuentes consultadas

- https://fdc.nal.usda.gov/download-datasets/
- https://fdc.nal.usda.gov/about-us/
- https://www.ars.usda.gov/is/np/NutritiveValueofFoods/NutritiveValueofFoods.pdf#page=9
- https://media3.neff-international.com/Documents/MCDOC02046151_Neff_Cookery_Book_2015.pdf#page=19
- https://www.nescafe.com/nz/recipes/cappuccino-recipe

Para repetir la auditoría desde la raíz del repositorio

    python3 -B scripts/smartmeasure/build_catalog.py --archive RUTA_AL_ZIP --check
    python3 -B scripts/smartmeasure/audit_catalog.py --archive RUTA_AL_ZIP

## Correcciones y seguridad

- La ayuda aparece también en compras con una sola fila dentro del historial y gestión.
- El motor rechaza perfiles con tipos inválidos. Los valores nominales se identifican en la interfaz.
- Se regeneró el paquete sin conexión y su huella de caché. La prueba de equivalencia protege contra desactualizaciones.
- La prueba conectada usa dos hogares sintéticos. Comprueba que el segundo no ve ni puede modificar la compra del primero. Las consultas de SmartMeasure en compras y recetas conservan los datos originales y no generan escrituras de la interfaz.
- No se añadieron rutas de escritura, permisos, migraciones ni llamadas a modelos.

## Validación local

- 3.200 pruebas aprobadas y 152 omitidas por condiciones de entorno.
- TypeScript, lint, compilación Next.js y prueba de Chromium sin conexión aprobados.
- Prueba E2E conectada aprobada con PostgreSQL y Redis temporales aislados. Los contenedores temporales se eliminaron.
- Pendiente la aprobación visual del propietario y la integración posterior en GitHub y staging.

## Límites

La validación comprueba la trazabilidad y el cálculo. No sustituye mediciones físicas de alimentos y utensilios domésticos. No se ha modificado producción.
