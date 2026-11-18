# 087 — Recuperar código Disney tras timeout

## Problema

La API externa de códigos puede agotar la búsqueda del correo y devolver error,
aunque Disney termine enviando el código. Repetir la solicitud puede consumir o
invalidar el código vigente.

## Comportamiento

- Al seleccionar Disney, el panel ofrece ingresar el código recibido por correo,
  incluso tras cerrar el error o recargar la página.
- El formulario acepta exactamente seis dígitos y deja claro que no solicita
  otro código.
- En un panel asociado a una conversación, el operador confirma explícitamente
  el envío del código por el endpoint de mensajes del CRM.
- En un panel sin conversación, el código se muestra para copiarlo manualmente.
- La entrada no se persiste como dato aparte. Si se envía, queda en el historial
  normal del chat; el formulario no la registra en otra parte.
- Si el envío queda incierto, se indica revisar el chat antes de reenviar.

## Límites

El CRM no controla la búsqueda del correo dentro del servicio externo. Esta
recuperación evita solicitar un OTP nuevo, pero no corrige el timeout de ese
proveedor.
