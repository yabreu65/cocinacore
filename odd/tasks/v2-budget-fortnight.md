# Presupuesto recurrente de 14 días

El propietario eligió ciclos de 14 días desde una fecha inicial elegida. Cada ciclo usa días calendarios de la zona horaria familiar, con inicio inclusivo y fin exclusivo. Antes de esa fecha no existe un ciclo activo.

La implementación local agrega importe y fecha opcionales a la configuración familiar, preserva datos de clientes anteriores, integra gastos registrados, resumen económico y objetivo del menú, y mantiene los permisos de propietario y administrador. La migración 032 es aditiva y no ha sido aplicada a una base persistente.

Validaciones: ciclo y fechas, compatibilidad, aislamiento por familia y rol con PostgreSQL desechable, gastos que cruzan de mes, pruebas de navegador móvil simulado y verificación de migraciones. Pendiente revisión visual en teléfono físico, ejecución completa de controles finales y entrega junto a las demás mejoras. No integrar ni desplegar antes de la revisión acordada.
