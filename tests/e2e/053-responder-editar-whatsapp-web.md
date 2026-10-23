# E2E — Citar y editar mensajes de WhatsApp Web

Este flujo requiere staging con `WHATSAPP_TRANSPORT=web`, una sesión QR de
prueba conectada y un chat de prueba allowlist. No ejecutarlo contra chats de
clientes.

1. Abrir un mensaje entrante de texto y elegir **Responder**. El compositor
   muestra la cita y permite cancelarla sin borrar el borrador.
2. Enviar respuesta de prueba. En WhatsApp el mensaje debe aparecer en el mismo
   chat citando el original; en el CRM se ve la vista previa de cita. Tocar
   **Ver mensaje original** centra la burbuja si todavía está cargada.
3. Repetir citando una imagen o documento; el CRM muestra su tipo/caption aunque
   no haya texto citado.
4. Enviar un mensaje de texto desde el CRM y, dentro del plazo de WhatsApp,
   elegir **Editar**. El texto anterior aparece en el compositor; guardar cambia
   la misma burbuja en WhatsApp y CRM y añade **editado**.
5. Editar un mensaje desde el teléfono enlazado y confirmar que la misma burbuja
   del CRM cambia por SSE, sin duplicado.
6. Confirmar que no hay acción Editar en entrantes, multimedia, mensajes
   vencidos ni canales diferentes; una manipulación de ID a otra conversación o
   sesión devuelve error y no manda el texto.
7. Intentar una edición rechazada por WhatsApp (mensaje fuera de plazo). El
   mensaje local conserva el contenido original y el texto permanece en el
   compositor para copiarlo o corregirlo.
