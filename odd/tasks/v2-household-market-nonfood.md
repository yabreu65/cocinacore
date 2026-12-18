# Mercado familiar: productos no alimentarios — pendiente de implementación

Solicitud: sugerir artículos de higiene y limpieza como ayuda optativa. La familia elige qué necesita y las cantidades; las sugerencias pueden orientarse por cantidad de personas, sin dar por hecho que todas las familias consumen lo mismo. Usar la lista de compras existente, incluida su modo sin conexión, y reflejar compras confirmadas en una sección de despensa para el hogar.

Hallazgo en la arquitectura actual: la confirmación de compras crea un registro en recipe_inventory_items, y los contextos de recetas y sustituciones leen inventario para el modelo. Además, la agrupación y la lista offline clasifican por nombre. Agregar cloro, jabón u otros artículos como si fueran ingredientes permitiría que aparezcan en sugerencias de cocina y perdería la separación de tipo en sincronización. No usar clasificación por nombre como barrera de seguridad.

Diseño pendiente: introducir una distinción persistida y validada de productos alimentarios y artículos del hogar en compras e inventario; mantener el tipo desde selección hasta consolidación, modo offline, sincronización y transferencia; restringir todas las consultas y contextos culinarios a alimentos; evitar que artículos con nombres iguales de distinto tipo se agrupen; mantener compatibilidad con datos existentes, aislamiento por familia, operaciones repetidas y modo sin conexión. Catálogo acotado y editable, cantidades siempre sugeridas y confirmadas, con categorías claras. Probar los recorridos online/offline, el traspaso, seguridad de recetas y concurrencia con una migración aditiva y PostgreSQL desechable. No implementado ni desplegado.


## Presupuesto alimentario
El gasto semanal, mensual y de 14 días incluye únicamente movimientos asociados a alimentos. La separación usa el tipo persistido en el inventario y mantiene el alcance de familia; no usa el nombre del producto. Los informes generales de compras siguen incluyendo artículos del hogar. Comprobar en PostgreSQL y en el recorrido offline con una compra doméstica con precio antes de integrar.
