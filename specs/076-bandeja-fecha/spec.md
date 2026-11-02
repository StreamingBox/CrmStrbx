# Chats que escribieron en una fecha

La Bandeja ofrece «Sin filtro de fecha», «Me escribieron hoy» y «Elegir fecha».
El día se interpreta en America/Bogota. Solo cuentan mensajes entrantes de
chats individuales: un saliente del operador o un grupo no incorpora un chat.

Se consulta todo el historial disponible usando la fecha original del mensaje
(`wa_timestamp`, con `created_at` como respaldo). Un mensaje importado tarde
conserva su día; un chat que escribió en varias fechas puede figurar en todas
ellas. La lista incluye cada conversación una sola vez y conserva su línea.

El filtro combina etapa, etiquetas, no leídos y búsqueda. La búsqueda limita
las coincidencias después de restringir los chats por fecha. Los mensajes
nuevos actualizan la lista en vivo; mientras el filtro esté activo se revisan
los identificadores cada 30 segundos para incorporar sincronizaciones antiguas.

Quitar la fecha conserva los demás filtros. Elegir «Todas» o «Grupos» quita
la fecha para recuperar la navegación normal. Los controles se ajustan al móvil.
Los endpoints están autenticados, restringidos a la organización y sin caché.

Validación: límites de medianoche colombiana, fechas imposibles, exclusión de
grupos y salientes, historial de días anteriores, actualización en vivo,
desactivación del filtro, aislamiento de organización y búsqueda con fecha.
