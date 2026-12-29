# CC06 — Modo cocinar paso a paso

Base local `c6bc9f5`. CC05 aprobado visualmente al continuar.

Objetivo: facilitar seguir una preparación desde el teléfono, con un paso visible, avance claro y controles grandes.

Alcance: reutilizar el modo cocina, temporizador y tutor existentes en recetas guardadas y preparaciones generadas desde el planificador. Mantener restricciones del modo guardado, instrucciones originales y separación entre terminar el recorrido y registrar consumo.

Aceptación: iniciar, avanzar, retroceder, terminar y revisar; conservar el temporizador al cambiar de paso; mostrar ingredientes disponibles para preparar cuando existan; permitir salir. Sin instrucciones válidas no se inventan pasos. No se realizan escrituras de inventario ni llamadas de IA al navegar.

Fuera de alcance: cambios de sesiones persistentes, esquema, generación de recetas y despliegues externos.

Validación local: 53 pruebas específicas aprobadas, TypeScript y ESLint completo correctos y compilación Turbopack correcta. Navegador verificado con una receta guardada, desde el inicio hasta el segundo paso y el regreso al primero. Las pruebas cubren también finalización, salida y preparaciones generadas. No se solicitó generación de IA ni se modificó inventario. Aprobación visual pendiente.

Revisión posterior de porciones: la navegación a Cocinar ahora conserva la cantidad elegida y el ingrediente expresado en porciones se ajusta para mostrarlo sin inferir existencias. Se mejoró la presentación de fracciones y unidades. Los pasos siguen mostrando el texto original con aviso cuando cambia la cantidad. Navegador local verificado con 2 y 6 porciones. Aceptación visual: el usuario aprobó continuar con CC07.

Corrección de porciones `3b1954361a7ee5c3c40f5a5d2aaec701068f40f8`, árbol `d216d45f8c7ba80cbd02ff8e12116c4d605501d4`. Puerta nativa aprobada.
