# Reacciones por WhatsApp sin Chromium

## Preparación

- Desplegar la misma versión de la app y de los conectores Rust de WhatsApp 2 y 4.
- Confirmar que ambas líneas figuren conectadas y que los chats estén vinculados a su cuenta correcta.

## Criterios de aceptación

1. Abrir un mensaje de WhatsApp 2 o 4 y abrir el selector de reacciones. No debe aparecer el error de sesión de Chromium.
2. Reaccionar a un mensaje entrante y a uno saliente; WhatsApp debe mostrar la reacción desde la misma línea del chat.
3. Reemplazar la reacción y luego quitarla con la opción vacía; WhatsApp debe reflejar ambas acciones.
4. En un grupo, reaccionar a mensajes de distintos participantes; la reacción debe referenciar al participante del mensaje seleccionado.
5. Abrir un chat de una línea Chromium y verificar que su lectura y envío de reacciones continúen usando el flujo existente.
6. Si una sesión Rust está desconectada, el CRM debe mostrar un fallo de envío sin intentar la sesión de otra línea.
