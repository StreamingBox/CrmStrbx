# Navegación entre secciones

El menú consultaba todas las conversaciones después de cada evento para sumar
no leídos. En producción, 1.064 chats generaban 935.624 bytes por consulta;
además, cada consumidor de eventos abría otra conexión SSE y la recuperación
de sesiones WhatsApp bloqueaba el layout.

- El menú recibe solo el total de no leídos, autenticado y limitado a su
  organización, excluyendo las conversaciones del Laboratorio.
- Los componentes comparten una conexión SSE por pestaña y conservan sus
  callbacks, reconciliación tras reconexión y limpieza al cerrar sesión.
- La sesión y la marca se reutilizan únicamente dentro de cada render de
  servidor. Los permisos se vuelven a consultar en las siguientes peticiones.
- WhatsApp se recupera después de servir la pantalla; las revisiones simultáneas
  se comparten y se limitan a una cada 30 segundos por organización.
- La navegación muestra una carga de sección con el menú disponible.
- Al volver a Bandeja, Contactos o Pipeline, se muestra la última lista de esa
  sesión mientras se consulta la versión actual. Las copias viven únicamente en
  memoria, caducan al minuto, tienen un límite de ocho entradas y se descartan
  al cambiar de usuario u organización. Las ventas y otras operaciones siguen
  comprobando sus datos y permisos en el servidor.
- Contactos conserva filtros y página al volver; solo escribir en el buscador
  espera 250 ms. Paginar, filtrar y abrir la sección inicia la consulta enseguida.
- Bandeja dibuja 40 chats inicialmente y añade bloques al acercarse al final
  de la lista. La búsqueda, los filtros, contadores y acciones en lote consideran
  todas las conversaciones, incluidas las que aún no se dibujaron.

Validación: pruebas de ciclo de vida SSE, aislamiento y caducidad de copias,
reanudación, ámbito SQL del contador y navegación con HTTP local y datos ficticios.
