# Soporte de cuentas desde la conversación

Fecha: 2026-11-04. Carril completo por registro persistente de entregas.

## Problema y comportamiento

El botón Soporte abre códigos, no el reporte de novedades de Streaming Box.
El operador necesita reportar una cuenta con su ID, descripción y foto, ver el
resultado y entregar el reemplazo al mismo cliente sin salir del chat.

## Criterios de aceptación

- Códigos conserva su consulta y envío; tiene nombre y botón propios.
- Soporte abre un formulario responsive en el chat y existe en el menú.
- Al abrirlo desde una conversación, muestra un selector con las cuentas activas
  vinculadas al chat. Si encuentra una, completa su ID; si encuentra varias,
  permite elegir cuál reportar. El ID queda editable y, si no se encuentran
  cuentas o falla la consulta, el operador puede escribirlo manualmente.
- Reutiliza sesión admin de Streaming Box con cookies, sin copiar sus secretos.
- Exige ID válido, descripción de 10–2000 caracteres y JPG/PNG/WEBP de hasta 6 MB.
- Respeta la elegibilidad y stock de la API existente: no fuerza reemplazos.
- Si crear un reporte devuelve un reemplazo confirmado con mensaje de entrega,
  se envía ese mensaje a la conversación capturada al abrir el panel, por su línea.
- Un caso pendiente/sin stock/reparado sin reemplazo no entrega otra cuenta.
- La entrega se registra por organización y ticket; reabrir, doble clic o reintento
  no duplica el mensaje ni permite asociarlo a otro chat. Un envío incierto requiere
  revisar el historial; jamás vuelve a ejecutar el reemplazo.
- Se puede consultar el seguimiento paginado y entregar un reemplazo resuelto
  posteriormente mediante acción explícita del operador.
- Fallos de sesión, API, subida o WhatsApp se muestran sin perder el resultado.

## Alcance y revisión constitucional

Conector opcional bajo STREAMING_BOX_SALES, sin dependencias nuevas. Se conserva
la autorización CRM y admin externa. La BD guarda asociación y estado de envío,
no otra copia de credenciales; la entrega queda en el hilo existente. Exclusión
de grupos y destino fijo. Pruebas de mutaciones con mocks, sin tocar cuentas ni
clientes reales. No modifica el agente ni sus reglas comerciales.

No se replica la lógica de garantía, equivalencias o reemplazo de la API; tampoco
se reintenta automáticamente una escritura incierta ni se cambian otros sitios.
