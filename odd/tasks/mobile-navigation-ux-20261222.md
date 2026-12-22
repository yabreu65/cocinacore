# UX01–UX05 — aceptación móvil de navegación y biblioteca
Base revisada: 6881cd2d8b9a04bb7f2d84d9c2f916aaebcb8170. Aprobación del propietario: 22/12/2026. Trabajo local en rama separada, sin GS.
Hallazgos reales de staging: 390×844 encabezado sticky 53 px, navegación inferior 61 px, catálogo 3095 px y resultados a ~2584 px. Selección de Mediterráneo dejó filtros a y=16 bajo el encabezado (y=53). Biblioteca estaba dentro de Más. 320×667 y 430×932 sin overflow horizontal; navegación accesible pero mejorable. Administración revisada en código (sesión no disponible).
## Unidades y alcance
- UX01/UX02: HouseholdShell, encabezado superior con menú accesible, nombre de sección, shortcuts inferiores Inicio/Recetas/Biblioteca/Planificar/Compras, estado activo, foco, bloqueo de scroll, área segura. Preservar navegación de escritorio, permisos y logout offline.
- UX03: LibraryClient y CatalogDiscovery: búsqueda visible, filtros avanzados compactos, regiones con disponibilidad primero y expansión móvil, acceso rápido a resultados, foco/scroll no ocultos, mantener nueve fotos/créditos, recuentos y selección RAG exacta. Sin cambio a datos/clasificación/DTO.
- UX04: OwnerShell, encabezado móvil compacto sticky con menú y logout accesible; cerrar al navegar, Escape, y mantener sidebar de escritorio. Ajuste visual de Biblioteca global en móvil si necesario.
- UX05: pruebas unitarias y E2E relevantes, dimensiones 320/390/430 y desktop, comprobar menú, foco, overflow, estado activo, scroll y filtros/fuentes; pruebas completas TS/ESLint/Vitest/build, gate nativo y aceptación visual local antes de staging.
Paths permitidos: frontend/src/app/components/HouseholdShell.tsx, household-nav.ts (y pruebas), frontend/src/app/library/{LibraryClient.tsx,CatalogDiscovery.tsx,tests existentes}, frontend/src/app/owner/{OwnerShell.tsx,global-books/page.tsx,tests existentes}, frontend/e2e/specs/{household-home-mobile-navigation,catalog-l03-acceptance,owner-health,owner-mobile-ux}.spec.ts, y este registro. Sin dependencias, migraciones, escrituras a datos reales, producción, staging, llamadas de IA/email. No push/merge antes de aprobación de aceptación local. Todo hallazgo fuera de alcance se documentará.

## Evidencia técnica local previa al commit
- 94 pruebas focalizadas aprobadas; 3124 unitarias aprobadas, 139 omisiones condicionadas al ambiente, TypeScript y ESLint completos correctos.
- E2E: PostgreSQL pgvector 16 y Redis aislados en loopback, ledger canónico 001–036, proveedor simulado, correo en captura local. Build standalone exitoso; todos los casos seleccionados aprobados.
- 27 passed (2.2m)
- Revisión exacta del diff: presentación, navegación y pruebas; sin cambios de DB, APIs, proveedores, dependencias ni permisos. Staging y producción permanecen sin cambios. Aceptación visual del propietario pendiente.

## UX04.1 — Homogeneización del administrador móvil (observación del propietario)
Base: ab5f8c5dad76b2070bd58eb3ebdf493dbd04dad5. Alcance: OwnerShell, su E2E, prueba de presentación SSR owner/page.test.tsx y este registro. Menú lateral verde oscuro, selección champagne igual al cliente, barra inferior móvil verde con cinco accesos existentes (Resumen, Biblioteca, PDF, Cargar, Estado); desktop sin cambios. Mantener cierre de sesión y permisos, foco, Escape, fondo inerte, scroll bloqueado, áreas seguras; verificar 320/390/430 y desktop, colores del menú/barra, destinos y contenido no cubierto. Sin IA, email real, datos, dependencias, staging ni producción.

### Evidencia UX04.1
- TypeScript, ESLint y Vitest completos correctos. E2E con PostgreSQL/Redis desechables, correo capturado, proveedor simulado. Sin escrituras a datos reales.
- Tests  3124 passed | 139 skipped (3263)
- 5 passed (2.5m)
- Diff revisado: solo presentación/navegación de administración y su prueba; no se modifican permisos, APIs, dependencias ni esquema. Aceptación visual local pendiente.

## UX04.2 — Unificación del footer móvil del cliente (aprobado por el propietario)
Base: da80fa2ff715a9d8093b6cacadcfeeb594831914. Alcance: HouseholdShell, su E2E y este registro. Aplicar exactamente la paleta de la barra administrativa (verde inverso, crema, selección champagne, foco champagne), preservando los cinco destinos, accesibilidad, área segura, posición y comportamiento en desktop. Comprobar equivalencia de colores con el encabezado y selección del menú, 320/390/430, interacción de rutas y desktop. Sin cambios de datos, esquema, API, permisos, proveedores, dependencias, staging ni producción.

### Evidencia UX04.2
- TypeScript, ESLint y Vitest completos correctos. E2E con PostgreSQL/Redis desechables, correo capturado, proveedor simulado. Sin escrituras a datos reales.
- Tests  3124 passed | 139 skipped (3263)
- 5 passed (2.6m)
- Diff revisado: solo estilo de navegación del cliente y su prueba; no se modifican permisos, APIs, dependencias ni esquema. Aceptación visual local pendiente.
