# Fuente de libros para menús de reuniones

El propietario pidió elegir libros también en C05. La opción predeterminada sigue siendo la propuesta general; el usuario puede elegir todas las fuentes, sus libros, la biblioteca general o un título concreto. Hay un enlace a la biblioteca. La búsqueda usa el contexto autenticado y el proveedor de embeddings configurado, por lo que puede tener costo de API. La consulta falla sin cambiar de fuente si no se encuentran fragmentos relevantes.

El resultado enumera los fragmentos consultados y aclara que los platos pueden ser adaptaciones: no certifica que cada receta sea una reproducción literal ni que el modelo haya seguido cada fragmento. Se mantienen las restricciones y las validaciones de porciones y despensa existentes.

Pruebas de selección y denegación en API, catálogo con aislamiento en PostgreSQL desechable, y navegador con servicio de libros simulado. Pendientes prueba real con OpenAI y libros propios, revisión visual en teléfono físico y revisión antes de integración o despliegue.
