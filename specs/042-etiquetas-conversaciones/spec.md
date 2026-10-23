# 042 — Etiquetas de conversaciones

**Carril:** ciclo completo. Introduce persistencia relacional y añade las
etiquetas al DTO interno de la bandeja.

## Problema

La bandeja solo permite organizar chats por etapa del pipeline. El operador
necesita crear etiquetas propias —por ejemplo, «Pago pendiente» o «VIP»— y
asignarlas a conversaciones para reconocerlas de un vistazo.

## Historias

### P1 — Crear y asignar etiquetas

Desde los detalles de un chat, el operador crea una etiqueta con nombre y color,
y la asigna o quita de esa conversación. Las etiquetas pertenecen a la
organización, se pueden reutilizar entre chats y sobreviven al refrescar la
página.

**Aceptación:**

1. Una etiqueta nueva aparece en la lista de opciones sin recargar la página y
   queda asignada al chat desde el que se creó.
2. Pulsar una etiqueta alterna su asignación; al volver a abrir el chat, el
   estado sigue guardado.
3. Una etiqueta con el mismo nombre (ignorando mayúsculas y espacios externos)
   no se duplica dentro de la organización.
4. Ningún usuario puede consultar o asignar etiquetas de otra organización.

### P2 — Identificar chats etiquetados en la bandeja

Las etiquetas asignadas aparecen como distintivos en la fila del chat.

**Aceptación:**

1. La fila muestra nombre y color de cada etiqueta asignada.
2. Un chat sin etiquetas conserva el aspecto actual.
3. Si se modifica una etiqueta desde los detalles, la bandeja actualiza sus
   distintivos.

## Decisiones y límites

- La etiqueta se asigna a la **conversación**, no al contacto: dos chats del
  mismo teléfono recibidos por líneas distintas pueden organizarse diferente.
- Se puede crear y asignar/quitar en esta entrega. Renombrar, borrar etiquetas,
  filtros por etiqueta y sincronizarlas con WhatsApp quedan fuera de alcance.
- Se ofrecen colores de una paleta fija, no valores CSS libres.
- Las etiquetas son internas del CRM; no envían metadatos al cliente ni a Meta.

## Criterio de éxito

El operador puede crear una etiqueta, aplicarla a un chat y distinguir ese chat
en la bandeja después de una recarga, sin que etiquetas de otras organizaciones
sean visibles.
