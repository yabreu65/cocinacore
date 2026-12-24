# ADM03 — Supervisión de reportes Premium (consulta)
Base exacta: e6b24b72cf8a49e789aec384410b4b7a1ec44fde. Aprobación del propietario: completar ADM02 y ADM03 localmente antes de staging.
Objetivo: sustituir el marcador pendiente por bandeja real de reportes con estados, totales, filtros, paginación y motivo. Solo administrador de plataforma autorizado; usar la política RLS existente y scopedTransaction, comprobar autorización dentro de la misma sentencia. No introducir nuevas capacidades de escritura. No mostrar identidad del denunciante, correos, contenido de recetas privadas, ni IDs de usuarios/hogares.
Alcance: frontend/src/lib/owner/premium-reports.ts y su prueba; frontend/src/app/owner/premium-moderation/page.tsx y prueba; OwnerShell, dashboard y su prueba; E2E owner-premium-reports y este registro.
Exclusiones: flujo de envío de reportes, cambios de estado, ocultar/restaurar contenido, eliminación, notificación, auditoría de decisiones y acceso a datos privados; futuras unidades de producto, no existen permisos de escritura aprobados. Sin migraciones, IA, cambios RLS ni gasto. Sin push, merge, staging o producción.
Aceptación: no acceso anónimo o cliente; recuentos reales y cero verificado, estado indisponible seguro; filtrado y navegación móvil sin desbordamiento; pruebas unitarias, seguridad en PostgreSQL desechable, navegador, build, hook nativo y regresión.

### Evidencia ADM03
- TypeScript, ESLint y Vitest completos correctos. E2E con PostgreSQL/Redis desechables, correo capturado, proveedor simulado. Sin escrituras a datos reales.
- Tests  3144 passed | 139 skipped (3283)
- 6 passed (1.8m)
- Lectura con identidad de plataforma y RLS vigente; validación de identidad en la misma consulta, sin privilegios nuevos ni cambios de estado. Sin datos del denunciante ni lectura de recetas privadas. Aceptación visual local pendiente.
