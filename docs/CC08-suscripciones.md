# CC08 — Suscripciones y transferencias

## Funcionamiento

El titular del hogar o administrador de una cuenta profesional abre Mi plan, elige Argentina o Venezuela y consulta los datos bancarios habilitados. Transfiere el importe indicado y adjunta una imagen PNG o JPG de hasta 2 MB con la referencia bancaria.

En Administración, Suscripciones y pagos permite configurar precios por plan y país, descargar comprobantes privados y aprobar o rechazar cada solicitud. Antes de aprobar se debe verificar el ingreso y el importe en la cuenta bancaria. El rechazo exige un motivo visible para el cliente.

Cada aprobación suma 30 días desde la fecha más lejana entre el momento de aprobación, el fin de la prueba y la vigencia pagada. Una solicitud pendiente presentada antes del vencimiento conserva el acceso durante un máximo de 48 horas después del vencimiento. Una solicitud rechazada no extiende la vigencia.

## Activación

La migración 039 es aditiva. Antes de aplicarla en otro entorno, realizar un respaldo y usar el migrador del proyecto con 039 como migración pendiente esperada. Validar la migración y los permisos antes de habilitar el acceso comercial.

No hay tarifas ni cuentas bancarias preconfiguradas. El administrador debe cargar los datos reales y habilitar cada tarifa. Los valores se expresan en ARS para Argentina y VES para Venezuela.

La restricción por vencimiento se activa explícitamente con `COCINACORE_BILLING_ENFORCEMENT=true`. Por defecto está desactivada. Al activarla, las cuentas vencidas conservan acceso a Mi plan y a las rutas de autenticación. Las cuentas históricas sin fechas válidas mantienen su acceso hasta que se defina su situación.

No hay conexión automática con bancos ni cobros recurrentes. Los comprobantes se guardan en PostgreSQL bajo aislamiento por hogar, con acceso privado y descarga autenticada. El respaldo de la base incluye estos datos y debe protegerse con los controles habituales.
