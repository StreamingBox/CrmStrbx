# 041 — Respuestas rápidas

**Carril:** ciclo completo. Agrega una tabla por organización y endpoints de
gestión/consumo.

## Problema

La pantalla actual crea plantillas de Cloud API y las envía a revisión de Meta.
Quien atiende desde WhatsApp Web necesita guardar textos frecuentes en el CRM y
pegarlos en el chat con un comando, sin crear una plantilla de Meta.

## Decisiones

- Las respuestas rápidas son fragmentos de texto del CRM, no objetos de
  WhatsApp/Meta. Se guardan en MariaDB y nunca llaman a Graph API ni requieren
  aprobación.
- Cada atajo es único por organización, se normaliza a minúsculas y se invoca
  como `/atajo`; admite letras, números, `_` y `-`.
- Al elegir un resultado, el compositor reemplaza el comando por el texto; no lo
  envía automáticamente. El operador puede editarlo y enviarlo con el flujo
  normal del canal.
- No se cambian las plantillas oficiales existentes: siguen disponibles en una
  pestaña separada para Cloud API y conservan su aprobación/sincronización.
- Una respuesta rápida no omite límites o reglas de envío de Cloud API; en
  WhatsApp Web viaja como un mensaje de texto común.

## Criterios de aceptación

- Crear, listar, editar y borrar atajos, aislados por `organization_id`.
- El atajo acepta minúsculas, números, `_` y `-`; se normaliza al escribir y es
  único por organización.
- En el compositor, escribir `/` abre coincidencias; filtrar mientras se
  escribe, navegar con flechas, insertar con Enter/clic y cerrar con Escape.
- La inserción preserva el texto alrededor del comando, deja el cursor listo y
  no dispara un envío.
- La pestaña de respuestas rápidas no consulta Meta. La pestaña de plantillas
  oficiales conserva la interfaz y los endpoints actuales.
- En WhatsApp Web el texto insertado se envía con el envío de texto ya existente.
