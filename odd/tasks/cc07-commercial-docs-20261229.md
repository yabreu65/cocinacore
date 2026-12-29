# CC07 — Página comercial y documentación

Base local: `3b19543`. CC06 aprobado visualmente por el usuario.

Objetivo: explicar a una familia qué aporta CocinaCore y cómo empezar a utilizarla.

Alcance: actualizar la portada pública con funciones existentes, un ejemplo identificado como ilustrativo y acceso a una guía pública y a la información del plan Hogar. Mantener enlaces a registro, ingreso y documentos legales. Añadir metadatos y sitemap para las páginas públicas.

Aceptación: portada y páginas públicas legibles en móvil y escritorio, enlaces funcionales sin sesión, información coherente con el registro actual. La prueba de Hogar dura 14 días por defecto y el registro actual no solicita tarjeta. No anunciar precios o pagos sin habilitación. Las guías no muestran datos privados.

Fuera de alcance: pagos, cambios de autenticación, condiciones legales, datos de clientes y despliegue externo.

Validación local: 3 pruebas específicas aprobadas, TypeScript y ESLint completos correctos, compilación Turbopack correcta. Se verificaron en navegador la portada, la navegación a guía y plan y la apertura de una pregunta frecuente. Se usaron datos ilustrativos inventados. Los documentos legales existentes mantienen su aviso de revisión legal pendiente. Aprobación visual pendiente.

## Revisión de producto sobre 83c62d6

El usuario pidió revisar y mejorar la portada, la guía pública y el plan Hogar según el funcionamiento de CocinaCore. Se incluye una demostración local de porciones, medidas y faltantes, contenido y navegación móvil de esas tres páginas y pruebas. La demostración debe funcionar sin cuenta, sin acceder a la despensa real ni escribir datos. Se mantienen las condiciones actuales de la prueba, las rutas privadas y las exclusiones anteriores.

Validación de la revisión de producto

- 10 pruebas enfocadas aprobadas, incluidas las tres cantidades de la demostración y las conversiones de volumen. TypeScript, ESLint completo y compilación Turbopack aprobados.
- En navegador se cambiaron las porciones de 4 a 2, 6 y 4. Se comprobaron los resultados, el enlace a la guía, la respuesta sobre compras sin conexión y la navegación al plan. Se revisó el diseño de las tres páginas con el HTML y CSS compilados a 390 × 844, sin dispositivo físico.
- La demostración usa cantidades ilustrativas y el conversor de volumen existente. No consume IA, datos de cuenta ni inventario. No se modifican permisos, pagos, rutas privadas, esquema o documentos legales.
- Antes de la venta, completar en CC08 el precio y las condiciones de continuidad tras la prueba. La aceptación visual de esta revisión sigue pendiente.
