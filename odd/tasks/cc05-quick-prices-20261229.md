# CC05 — Carga rápida de precios

Base local `75fe6f0`. CC04 aprobado visualmente al continuar.

Objetivo: actualizar precios de referencia de varios alimentos desde Mi despensa.

Alcance: formulario adaptable a móvil con búsqueda, moneda y base visibles por lote. Guardar únicamente importes ingresados mediante la API de precio existente y su revisión de inventario. Informar resultados parciales y permitir revisar conflictos. No modificar existencias.

Aceptación: los precios válidos quedan asociados a su moneda y cantidad de referencia; los vacíos se omiten; los inválidos impiden iniciar el guardado; cambios concurrentes no se sobrescriben; un fallo incierto exige recargar antes de reintentar.

Fuera de alcance: compras y movimientos ficticios, cambios al historial de compras, migraciones, nuevos servicios y despliegues externos.

Validación local: 9 pruebas específicas aprobadas, TypeScript y ESLint completo correcto y compilación Turbopack correcta. Navegador verificado hasta completar moneda común sin guardar datos de prueba. La referencia manual no crea pagos ni movimientos del historial de compras. Aceptación visual: el usuario autorizó continuar con CC06.

Implementación `c6bc9f5a0fcf53e6e6912c729da1af3a513e3f8e`, árbol `0f5b469f47b37086e835c0b9e71e0aa4d06f6e`. Puerta nativa aprobada.
