# ADM01 — Supervisión de indexación global
Base: e46e76710fc0faaae92a760f07bdf623711010ba. Aprobación del propietario: 22/12/2026. Implementación local sin GS.
Alcance: frontend/src/lib/owner/indexing{,.test}.ts, frontend/src/app/owner/indexing/{page,page.test}.tsx, frontend/src/app/owner/{OwnerShell,page,page.test}.tsx, frontend/e2e/specs/owner-indexing.spec.ts, y este registro.
Aceptación: autorización exclusiva de administrador antes de leer; una consulta parametrizada de solo lectura, sin datos privados de hogares, sin texto ni rutas de almacenamiento; recuentos reales de libros/PDF/fragmentos, compatibilidad con modelo RAG exacto incluido legado, páginas verificables sin declarar exhaustividad, estados y fallo explícito sin falsos ceros; menú activo en escritorio/móvil, búsqueda, cobertura de pruebas de seguridad y presentación, regresiones TS/ESLint/Vitest/E2E/build. Sin migraciones, gastos de IA, reindexación, dependencias, correo, staging ni producción. Reindexación y registro de ejecuciones históricas quedan fuera de ADM01.

Primera prueba E2E: RLS ocultó correctamente fragmentos al consultar sin contexto. Corrección: usar scopedTransaction con identidad de la sesión ya verificada, además del filtro global explícito. No se cambia ninguna política ni rol. Repetir la validación integral.

### Evidencia ADM01
- TypeScript, ESLint y Vitest completos correctos. E2E con PostgreSQL/Redis desechables, correo capturado, proveedor simulado. Sin escrituras a datos reales.
- Tests  3131 passed | 139 skipped (3270)
- 4 passed (2.1m)
- Diff revisado: consola global de solo lectura, navegación, agregación de datos y pruebas. Sin cambios de esquema, permisos, dependencias ni proveedores. Aceptación visual local pendiente.
