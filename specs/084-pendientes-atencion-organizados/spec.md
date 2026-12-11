# Pendientes de atención organizados y cierre masivo

**Feature Branch**: `feat/daily-conversation-learning`
**Created**: 2026-11-06
**Status**: Implemented
**Input**: User asks to organize the pending-attention queue and mark already-attended conversations in bulk.

## User scenarios

### 1. Encontrar casos por tipo (P1)

Al abrir Pendientes, el operador ve grupos separados por código, soporte y venta,
con prioridades y paginación claras. Dentro de cada grupo se atiende primero lo
más antiguo. La fecha y el tiempo de espera de cada fila corresponden al último
mensaje que muestra la vista previa; el orden conserva la antigüedad del pendiente
sin respuesta más antiguo. Cada fila abre el chat correspondiente.

**Acceptance**: Todos conserva la prioridad código → soporte → venta; cada grupo
tiene encabezado y cantidad visible en la página. La paginación sigue siendo de
20 filas y funciona aunque un grupo continúe en la página siguiente.

### 2. Marcar atendidos en lote (P1)

El operador puede seleccionar conversaciones de la página y marcarlas atendidas,
o confirmar el cierre de todos los pendientes de los últimos 30 días, incluidas
las demás páginas.

**Acceptance**: El total afectado se informa. Los chats marcados salen de la cola
sin crear mensajes, cambiar la etapa, leer el chat, pausar/reactivar el agente,
quitar etiquetas ni cambiar el estado de WhatsApp. Una conversación vuelve a la
cola si llega un mensaje nuevo después de la revisión.

### 3. Conservar el alcance correcto (P1)

Solo se aceptan casos pendientes de la misma organización que ya muestra la
cola. Grupos, pruebas, revendedores, personales, agradecimientos aislados,
mensajes ya respondidos y avisos de ausencia sin una nueva solicitud quedan
fuera.

**Acceptance**: La API recalcula elegibilidad al procesar una selección, ignora
IDs que ya no son pendientes o pertenecen a otro tenant, y no oculta mensajes
nuevos que llegan mientras se confirma una operación masiva. La confirmación
masiva usa una instantánea de los mensajes mostrados antes de pedir aprobación.

## Límites

- Marcar atendido solo gestiona la cola de pendientes; no afirma al cliente que
  recibió una respuesta ni escribe en el historial del chat.
- No se cambian las reglas del árbol de decisiones ni la política del agente.
- No se añade un historial permanente de acciones masivas ni una opción de
  restauración; un nuevo mensaje entrante crea un pendiente nuevo.

## Data

Cada conversación guarda el identificador del último mensaje entrante que el
operador marcó atendido. Se compara con el último mensaje entrante actual para
que mensajes posteriores reaparezcan sin borrar la marca anterior.

## Success

- El operador distingue visualmente los tres motivos de atención.
- Puede cerrar una selección o toda la cola visible de 30 días y ve el total.
- Una solicitud nueva vuelve a aparecer; el chat y la automatización conservan
  su estado previo.
