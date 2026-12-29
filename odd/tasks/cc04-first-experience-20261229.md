# CC04 — Inicio y primera experiencia

Base local `6b1d056`. CC03 aprobado visualmente por el usuario.

Objetivo: facilitar la primera visita de un hogar y reducir accesos repetidos en Inicio.

Alcance: usar los datos existentes del panel para distinguir hogares nuevos. Ofrecer cocinar ahora y abrir la guía existente como opciones voluntarias. Conservar el acceso a las funciones y el comportamiento de cuentas profesionales.

Aceptación: un hogar sin perfil, ingredientes ni recetas ve dos caminos claros. Un hogar con actividad conserva su panel habitual sin accesos duplicados a inventario y recetario. Las cuentas profesionales mantienen su experiencia. Un error de carga no se interpreta como cuenta nueva.

Fuera de alcance: cambios de autenticación, base de datos, preferencias culinarias, generación de recetas o despliegues externos.

Validación local: 11 pruebas específicas aprobadas, TypeScript y ESLint correctos, compilación de producción con Turbopack y Webpack correcta. La vista con el hogar existente se verificó en navegador. La primera visita se verificó mediante renderizado y pruebas de clasificación, sin modificar cuentas. Aceptación visual: el usuario autorizó continuar con CC05.

Implementación `75fe6f07425d70f49a811cbac4a62c3ea71c0512`, árbol `2fbacf12a59ad35bfe34f178dbc4ece61c994a5b`. Puerta nativa de pruebas aprobada.
