# Navegación rápida

Arnés: `node scripts/e2e-navigation.mjs`. Usa los componentes reales y un
servidor HTTP local con datos ficticios; no usa credenciales ni envía WhatsApp.

1. Abrir Bandeja con el menú montado. Existe una única conexión `/api/events`.
   Se dibuja el primer bloque; al desplazarse aparecen más. Buscar el chat
   1.064 lo encuentra aunque no estuviera dibujado.
2. Emitir una ráfaga de eventos: el menú consulta `/api/conversations/unread-count`
   sin volver a descargar la lista completa ni solapar consultas del contador.
3. Ir a Contactos y paginar: la consulta empieza sin el debounce del buscador.
4. Volver a Bandeja/Contactos con la API demorada: aparece la copia de la lista
   inmediatamente y la respuesta nueva reemplaza esa copia.
5. Cambiar la sesión ficticia: se descartan las copias y se cierra el SSE anterior.
6. En Next de producción, navegar entre secciones sin recargar el documento;
   el menú sigue disponible y aparece `Cargando sección…` mientras llega la ruta.
