# Plan — conversaciones ocultas compartidas

> **Registro posterior a la implementación (2026-11-09).** El trabajo se
> implementó antes de crear estos artefactos; este plan documenta el alcance y
> las comprobaciones realizadas, no afirma que antecedió al código.

## Alcance

- Persistir la visibilidad reversible por conversación en MariaDB.
- Excluir las ocultas de la Bandeja normal, la búsqueda normal y Pendientes.
- Añadir acceso a la lista oculta y restauración desde el menú contextual.
- Compactar el indicador visual de Atención humana.

## Puerta constitucional

- **Aislamiento de organización:** la mutación usa `organization_id` de la sesión
  y la consulta de conversación ya está limitada al tenant.
- **Persistencia compatible:** migración aditiva que incorpora un `datetime`
  nullable; no modifica ni elimina filas existentes.
- **Reversibilidad:** `hidden_at` se pone en una fecha al ocultar y vuelve a
  `NULL` al restaurar; los mensajes no se tocan.
- **Efectos externos:** la acción no llama al adaptador de WhatsApp ni al agente.

## Implementación y evidencia

- Campo Drizzle y migración MariaDB `0021_luxuriant_lila_cheney`.
- API interna de acciones y consulta de mensajes con modo ocultos.
- Bandeja con filtro, contador y acción reversible; Pendientes excluye ocultos.
- Verificación local: TypeScript, ESLint, compilación de producción y `git
  diff --check` completados antes de documentar.
- Pruebas automatizadas no ejecutadas.

## Despliegue / reversión

El arranque de la app aplica la migración. Desplegar solo `app` es compatible con
la versión anterior porque la columna es nullable y no cambia registros
existentes. Una versión anterior puede ignorar la columna; no debe eliminarse
durante una reversión.
