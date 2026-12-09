# M02 — Límites PDF privados
Decisión local provisional: 30 MiB por archivo privado (Home y Professional), máximo 500 páginas y 1000 fragmentos, cuotas de 5/15 libros intactas. No subir el techo nginx/API de 64 MiB ni el global de 50 MiB multipart; presupuesto cliente privado 63 MiB dejando 1 MiB para multipart, cálculo conservador previo a embeddings incluyendo vector y prueba. Límites simultáneos, no garantizar que un PDF de 30 MiB con 1000 fragmentos quepa. Mantener autorización, RLS, firma de embeddings y validación de cuerpo. Rechazar excedentes con 413 específico antes de guardar. No OCR ni cambios de infraestructura. Comprobar límites, memoria como evaluación preliminar (no carga VPS), costo estimado y pruebas; aceptación real pendiente.

## Evidencia local
- 56/56 pruebas focales en 7 archivos; 2652 aprobadas, 130 omitidas, 0 fallos de regresión; TypeScript, ESLint y build Webpack PASS.
- Pruebas de tamaño con archivo sintético de 30 MiB, un byte adicional rechazado; multipart superior a 64 MiB declarado y transmitido sin Content-Length devuelve 413 antes de guardar. Preflight rechaza exceso combinado antes de invocar embeddings, prueba de presupuesto privado/global diferenciado.
- Encontrado límite Next de 50 MiB; alineado a 64 MiB conservando proxy de autenticación. Transporte real getCloneableBody probado con PDF sintético de 30 MiB y 750 vectores; cuerpo >50 y <63 MiB, truncamiento con configuración anterior y recepción íntegra con la nueva.
- 30 MiB es decisión provisional local, no garantiza que cualquier PDF de ese tamaño quepa con su índice. Global 50 MiB, resto de rutas nginx 2 MiB. Memoria concurrente y carga real no medidas; evaluar en aceptación antes de producción.
- Coste orientativo OpenAI text-embedding-3-small US$0.02 por millón de tokens de entrada según ficha oficial consultada, no por bytes PDF.
- Sin migración, nuevas imágenes Docker, commit, merge ni despliegue. Local y staging HTTP 200.
