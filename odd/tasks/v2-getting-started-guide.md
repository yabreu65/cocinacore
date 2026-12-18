# Guía para empezar

Añade una guía permanente desde Inicio con pasos recomendados, rutas directas y las dependencias de precios, cantidades y presupuesto. No obliga a completar todos los pasos para cocinar. La ficha de receta ofrece ir directamente a la despensa si el costo es parcial o no está disponible. El listado no diagnostica todavía qué ingrediente o qué dato concreto falta; validar más adelante sin confundir errores de conexión o datos desconocidos con precios ausentes.

Revisión móvil física y aceptación visual pendientes. Sin integración o despliegue.

## Segunda unidad — progreso automático
La guía consulta las API autenticadas existentes sin mutar datos ni guardar un progreso duplicado. Distingue datos ausentes de consultas fallidas, excluye artículos no alimentarios, valida referencias de precio con el dominio existente y considera el inicio de los ciclos de 14 días. Muestra el siguiente paso y permite salir sin completar la configuración. Los indicadores reflejan el estado actual, no hitos históricos permanentes. Pruebas unitarias enfocadas 4/4 y ESLint enfocado PASS. Pendientes comprobación de tipos completa, navegador conectado y aceptación física. No integrar ni desplegar.
