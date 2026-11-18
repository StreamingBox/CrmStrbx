# Claridad de estados en la bandeja y filtros de recordatorios

**Carril:** ligero. **Puerta constitucional:** no se cambia el modelo ni un contrato publicado; la bandeja lee campos existentes y el filtro de plataforma opera sobre los recordatorios ya cargados.

## Problema

El operador puede confundir un chat leído con uno atendido y no siempre entiende por qué vuelve a pendientes. En el encabezado, las herramientas de soporte y códigos tienen nombres breves que no explican su propósito. El resumen por plataforma de recordatorios muestra cifras, pero no permite filtrar con ellas.

## Comportamiento observable y criterios de aceptación

- Cada pendiente identifica si tiene mensajes sin leer o si ya está leído pero sigue pendiente de atención.
- Si el chat vuelve a pendientes porque el cliente escribió después de marcarlo atendido, la fila lo explica explícitamente.
- Las herramientas del encabezado identifican por separado el soporte de una cuenta y la solicitud de códigos de acceso, también en pantallas angostas.
- El texto principal de la vista previa de los chats y de pendientes se lee sin depender de etiquetas diminutas.
- Al seleccionar una plataforma del resumen mensual, la lista del día muestra solo esa plataforma. El filtro se puede quitar y un día sin coincidencias explica cómo hacerlo.
- Los cambios no envían mensajes ni alteran el control del agente.

## Decisiones y alcance excluido

- No cambiar reglas de atención, marcado como leído, marcado como atendido ni automatizaciones.
- No agregar una dependencia de virtualización todavía: las filas tienen altura variable y hay que medir el rendimiento y definir navegación por teclado antes de sustituir la lista por una ventana virtual.
- Se conservan los colores y tokens actuales del producto; no se adopta el resultado Cyberpunk del generador, que no corresponde a un CRM operativo.
