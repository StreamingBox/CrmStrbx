# 054 — Borradores por conversación

**Carril:** ligero — comportamiento de la Bandeja; sin cambios de base de datos
ni de contratos externos.

## Problema

Al cambiar de chat, el compositor se desmonta y desaparece el texto escrito que
todavía no se ha enviado. Esto obliga a volver a escribirlo y puede hacer perder
respuestas largas.

## Comportamiento observable

- El texto sin enviar se conserva asociado a su conversación mientras la
  Bandeja permanece abierta.
- Al volver a esa conversación, el texto reaparece en el compositor sin
  enviarse.
- Los borradores de otros chats no cambian al editar, enviar o borrar el texto
  del chat actual.
- Un envío confirmado limpia el borrador de esa conversación; si falla, el
  texto permanece o se restaura.
- Los borradores viven solo en memoria mientras la Bandeja está montada. No se
  escriben en el servidor ni en el almacenamiento persistente del navegador.

## Criterios de aceptación

1. Escribir texto en el chat A, cambiar al chat B y volver al A restaura el
   texto exacto sin enviarlo.
2. Enviar el borrador del A no borra un borrador independiente del B.
3. Un fallo del envío no pierde el texto.

## Fuera de alcance

- Recuperar borradores tras recargar la página, cerrar la pestaña o iniciar otra
  sesión; se evita persistir texto de conversación en el navegador.
- Conservar archivos seleccionados para adjuntar al cambiar de chat; este cambio
  conserva el texto escrito en el compositor.

## Constitución

- **I y III:** los borradores son efímeros del cliente y se asocian por ID de
  conversación dentro de la sesión abierta; no se envían ni comparten entre
  organizaciones.
- **V y IX:** se validan los gates de código y se documenta la secuencia manual
  de cambio entre chats; no hay migración ni contrato que publicar.
