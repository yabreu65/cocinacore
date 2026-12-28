# SM09 — SmartMeasure sin conexión

## Alcance

Base f18290488b7709f94b90bd9d0a8ce44c63060f43. Rama feat/sm09-smartmeasure-offline-20261227.
El propietario aprobó SM07 en staging. SM08 corresponde a EditorialCore y se gestiona por separado.

Permitir convertir medidas y gramos sin conexión después de preparar el dispositivo con Internet. La calculadora reutiliza el motor, el catálogo, los perfiles y las referencias de cucharas existentes. Incluye conversión inversa y referencia personal temporal.

## Comportamiento

- La preparación guarda únicamente cuatro archivos públicos. No incluye cuentas, hogares, recetas, búsquedas ni resultados. Las solicitudes para guardarlos omiten credenciales.
- El nombre de la caché incorpora una huella de los archivos y del motor generado. La versión anterior se conserva si falla la descarga de la nueva.
- La preparación de compras sin conexión intenta preparar también SmartMeasure. Un fallo de SmartMeasure no impide preparar compras.
- Las cantidades originales y la cola existente de compras conservan su contrato de sincronización y aislamiento. Las estimaciones de SmartMeasure son temporales y no generan operaciones de compra.
- El catálogo y el motor se generan desde los módulos TypeScript existentes. La comprobación de generación detecta cambios pendientes.

## Validación local

- Pruebas de equivalencia entre el motor original y el paquete sin conexión para el catálogo y sus porciones, perfiles y conversiones. Pruebas del service worker para credenciales, fallos y conservación de cachés.
- Chromium móvil a 390 × 844 con pérdida de conexión real del navegador, recarga, conversión directa e inversa y cucharas con referencia personal.
- Tipos, lint y compilación de Next.js aprobados. Cobertura local con 3.198 pruebas aprobadas y 152 omitidas por condiciones de entorno.
- Tres pruebas E2E conectadas aprobadas con PostgreSQL y Redis temporales aislados. Verificaron compras sin conexión, reconexión, registro único, aislamiento de otros ámbitos y limpieza al cerrar sesión. Los contenedores temporales se eliminaron.
- Revisión visual local pendiente del propietario.

## Exclusiones

Sin migraciones, cambios de permisos, llamadas a IA ni modificaciones de datos persistidos. Sin despliegue a staging o producción.
