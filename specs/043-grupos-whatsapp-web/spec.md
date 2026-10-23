# 043 — Grupos en WhatsApp Web

**Carril:** ciclo completo. La función añade atributos persistidos a contactos y
mensajes, modifica el DTO de la bandeja y habilita un nuevo destino de envío.

## Problema

El adaptador QR ignora los mensajes cuyo chat termina en `@g.us`. El operador
tiene grupos en WhatsApp, pero no los ve en el CRM ni puede responder desde
allí.

## Historias y criterios de aceptación

### P1 — Recibir y separar grupos

1. Al conectar/reconectar la sesión QR, los grupos existentes aparecen como
   conversaciones vacías sin importar historial. Los mensajes nuevos llegan a
   la bandeja con el nombre del grupo y se agrupan por grupo y sesión.
2. La bandeja permite alternar entre **Chats** individuales y **Grupos**, con
   sus respectivos conteos. «Todas» conserva ambos tipos y los filtros de
   mensajes no leídos/anuncios siguen funcionando.
3. Los mensajes de grupo indican quién los escribió cuando WhatsApp Web ofrece
   el nombre del participante; el texto y los archivos conservan el contenido
   original.
4. Los grupos no consumen el consecutivo `Cliente #...`, no aparecen como
   prospectos en Contactos/Pipeline y no disparan respuestas automáticas del
   agente. El operador sí puede contestar manualmente.

### P2 — Responder al grupo correcto

1. Texto y multimedia enviados desde una conversación de grupo se entregan a
   su JID `@g.us` usando la sesión QR por la que entró el mensaje.
2. Los mensajes manuales enviados desde WhatsApp Web también se sincronizan en
   el mismo hilo de grupo y no crean chats duplicados.
3. Una respuesta a un grupo nunca se convierte en envío a un contacto
   individual ni se enruta por otra sesión.

## Decisiones y límites

- Se sincroniza la lista de grupos existentes al conectar la sesión, pero no se
  descarga el historial previo ni se crea un importador de participantes. Los
  mensajes se reciben desde que la sesión está conectada.
- Un grupo es un contacto técnico identificado por su JID, marcado como grupo,
  con teléfono y número de cliente nulos. No se crea un lead de pipeline.
- Las respuestas automáticas/IA quedan fuera de grupos para impedir mensajes
  inesperados a todos sus miembros. La respuesta manual desde el CRM sí está
  habilitada.
- No se sincronizan miembros, roles, ajustes, etiquetas ni reacciones del grupo
  con WhatsApp. Las etiquetas CRM existentes siguen aplicándose a la
  conversación.
- Esta función usa WhatsApp Web no oficial y hereda sus riesgos de sesión y
  restricciones; no cambia la Cloud API ni sus reglas.

## Criterio de éxito

Al escribir en un grupo desde WhatsApp, aparece una conversación bajo **Grupos**
con el título y remitente disponibles, y el operador puede responder y recibir
la respuesta en ese mismo grupo y sesión, sin crear un cliente individual ni
activar el agente automático.
