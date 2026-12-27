# Sincronizar lectura con WhatsApp

> Documentación posterior a la implementación, escrita para dejar registrados
> el comportamiento y los criterios verificables del arreglo.

## Problema

Al abrir una conversación o marcar varias como leídas en la Bandeja, el CRM
limpiaba el contador local, pero las sesiones WhatsApp 2 y 4 sin Chromium no
recibían el recibo nativo. WhatsApp seguía mostrando los chats como no leídos.

## Comportamiento observable

- Abrir un chat no leído o usar «Marcar como leídas» sincroniza la lectura con
  la sesión WhatsApp asociada a la conversación.
- Para enrutar una cuenta migrada, se valida el teléfono configurado de la línea
  por su ID; el teléfono del contacto solo se utiliza como destinatario.
- Abrir un chat también sincroniza WhatsApp cuando el contador del CRM ya está
  en cero, para corregir estados nativos que quedaron atrasados.
- Se emiten recibos para los mensajes entrantes guardados que siguen pendientes
  y se sincroniza el estado de lectura del chat entre dispositivos vinculados.
- WhatsApp Web con Chromium conserva su acción de lectura existente.
- El contador del CRM solo se limpia después de que WhatsApp confirme la acción.
  Si la línea falla o no confirma, el chat sigue pendiente y puede reintentarse.
- Un evento entrante nuevo durante la operación conserva su contador por encima
  de cero; no se borra como parte de una lectura anterior.

## Criterios de aceptación

1. Al abrir o marcar leído un chat de una línea Rust lista, la solicitud interna usa la
   cuenta, el chat y los IDs de mensajes de esa conversación y línea.
2. Una línea Rust configurada sigue usando ese conector aunque el teléfono del
   contacto sea distinto del teléfono propio de la línea.
3. El servicio rechaza referencias de mensajes que pertenezcan a otro chat o
   IDs con formato inválido.
4. Con la línea desconectada o sin confirmación, la respuesta informa el fallo
   y el CRM conserva el pendiente.
5. Con Chromium, `sendSeen()` sigue marcando el chat como leído.

## Fuera de alcance

No se cambia la ingesta de mensajes, los contadores de conversación, el flujo de
envío ni la recuperación histórica. El arreglo sincroniza las acciones iniciadas
desde el CRM; no importa estados de lectura que el usuario haya cambiado solo en
el teléfono hacia el CRM.
