# Aceptación integral — 2026-12-08
Rama fix/cc-staging-acceptance-20261207; base aeb1845. Conservar candidato; sin merge ni despliegue.

- Regresión final R4: 2674 aprobadas, 130 omitidas, 0 fallos. PostgreSQL desechable: 28 migraciones y 10/10 pruebas de despensa y biblioteca. Contrato CI y TypeScript aprobados antes de ajuste final; ESLint y 2 pruebas específicas de accesibilidad aprobados tras ajuste final.
- E2E R1 Turbopack no resolvió node_modules enlazado; R2 Webpack superó timeout inicial de 60s; R3 timeout de 180s permitió ejecutar 29 casos, 27 aprobados/2 fallidos por preferencias plegadas y selector ambiguo de cantidad. R4: 29/29 aprobados; ocho archivos seleccionados, proveedor Gemini simulado, PostgreSQL/Redis desechables; no es la suite E2E completa ni prueba real OpenAI. Ajustes: identidades de familia/plataforma separadas, accesibilidad de cantidad y mínimo, prueba abre preferencias opcionales. Limpieza del entorno R4 exitosa.
- Bloqueo independiente: owner_metrics_rls_guard devuelve false en PostgreSQL desechable con migraciones 001–028. Comparación exacta del conjunto de políticas de la vista 020: ocho adicionales legítimas (021 identity_tenants_currency_update; 024 cinco políticas first_admin_bootstrap en tenants/users/tenant_memberships/platform_owners; 025 documents_tenant_books_insert y documents_tenant_pdfs_insert). No se debilitó RLS ni se alteraron migraciones históricas. Recomendada migración aditiva para actualizar contrato exacto y sus atestaciones, con pruebas positivas y negativas; confirmar demás condiciones del guard antes de cerrar. No equivale a fallo del panel de consumo OpenAI.
- Pendientes: reparar guard de métricas, suite E2E completa, OpenAI real y configuración privada administrativa, revisión final y CI antes de integración y staging. No se modificaron entornos activos.

## Cierre de reparación 029
- Reparación implementada con la migración 029_owner_metrics_guard.bootstrap.sql, SHA-256 dee9e052c808058f54698f95f35f9272eadad8d5b7f3872077028a5afe10d4bf. Sustituye la definición existente de la vista sin cambios de propietario ni permisos, conserva el conjunto exacto de políticas y añade únicamente las ocho políticas históricas verificadas. Se exige la vía administrativa explícita y el manifiesto exacto; ninguna ejecución sobre entornos activos.
- PostgreSQL desechable: migraciones 001–029, verificación del registro y reprovisión aprobadas. Prueba negativa transaccional anterior: desviación de política produce siete NULL; rollback recupera los siete indicadores.
- Controles estáticos de bootstrap/migrador, CI E2E y Today aprobados. Contratos Node: 95/95. Verificador de artefactos y pruebas negativas de manipulación 029 aprobados; autorización histórica de despliegue intacta.
- E2E R5: 29/29, incluido el panel móvil con siete indicadores numéricos y sin aviso de indisponibilidad; proveedor simulado, sin consumo real de OpenAI. Limpieza exitosa.
- Instalador inicial: se actualizó la atestación exigida de 028 a 029; las versiones 024/028 se rechazan en el esquema 029. Integración real PostgreSQL desechable del primer administrador y seis pruebas del instalador aprobadas.
- Pendientes de aceptación global: suite E2E completa, prueba real OpenAI/consumo, revisión final, CI remoto y despliegue de staging autorizado. No se integró a main.

## Aceptación completa local
- R1 completo: 109 aprobadas, 4 fallidas y 1 no ejecutada por dependencia serial. Se corrigieron exclusivamente pruebas: abrir la vista detallada en dos casos de compras, esperar la receta propia sin contexto en modo bibliográfico automático, y comprobar la transición al grupo Marcados después de cada click de los 35 productos. La evidencia del caso sin contexto muestra el prompt de receta propia, no una fuga ni mezcla de documentos.
- R2 completo: 114/114 aprobadas (Chromium, PostgreSQL/Redis desechables, proveedor simulado, perfil y Today habilitados). Salida 0, limpieza 0. Regresión Vitest 2674 aprobadas, 130 omitidas por condiciones opt-in, cero fallos. TypeScript y ESLint completo aprobados; controles de contratos 95/95 y migraciones 29/29 previamente aprobados.
- OpenAI real, 8 dic: 3/3 aprobadas, receta 1239 tokens, menú 3053 tokens, tutor 640 tokens; total 4932. Solo datos sintéticos, clave configurada localmente, no expuesta; sin modificar configuración de staging. No se validó consulta oficial de costos: clave administrativa, proyecto y presupuesto aún no configurados.
- Candidato local aceptado para revisión e integración; CI remoto, revisión del diff y autorización de merge pendientes. Staging y producción no modificados.

## PR 169: corrección del contrato Step 4 (2026-12-09)
- CI 48217329860 falló en la prueba offline que asumía que la última migración era ordinaria. Reproducción local: límite 029 bootstrap, sin ejecución de SQL de migración.
- Separados los casos: límite administrativo sin aplicar SQL y rechazo explícito de la migración histórica 020 con la vía legacy. No se modifica migrador, manifiesto, SQL, permisos ni workflows.
- Step 4 y 12 contratos de CI locales aprobados; actionlint sin hallazgos. Se conserva el requisito de CI remoto aprobado antes del merge.
