# F02 — Login único y separación de plataforma/hogar
Rama existente fix/cc-staging-acceptance-20261207. Sin migraciones ni nuevas credenciales.
- /login único; destino decidido por servidor a partir de sesión real y plataforma autorizada en platform_owners, no del rol de propietario de hogar. /app es canónica; /dashboard alias.
- next solo acepta rutas internas del ámbito autorizado; roles de hogar no heredan privilegios de plataforma. UI protegida y API cruzada 403 en ambas direcciones. Sesiones revocadas no autorizan. Fallo de consulta no concede acceso.
- Reutilizar consulta RLS de propietario, sesión persistida y guards existentes. Proxy Node.js según documentación local Next 16, conservar autorización específica en handlers y layouts. No habilitar MFA/OAuth ni cambiar recuperación.
- Sustituir enlace de vuelta al hogar en panel de plataforma por cierre real de sesión. Validar roles, next cruzado/externo, 401/403 y errores de DB, regresión, build y aceptación conectada acumulada.

## Evidencia local
68 pruebas focales, 2593 aprobadas en regresión, 126 omitidas, TypeScript, ESLint y build Webpack correctos. Pendiente aceptación con cuentas reales y latencia. Sin despliegue.
