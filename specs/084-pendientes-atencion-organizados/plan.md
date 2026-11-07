# Plan: Pendientes organizados y atención masiva

**Branch**: `feat/daily-conversation-learning` | **Date**: 2026-11-06
**Spec**: `specs/084-pendientes-atencion-organizados/spec.md`

## Summary

Agrupar las filas por motivo sin cambiar su prioridad ni el tamaño de página;
permitir seleccionar una página o cerrar todos los pendientes de 30 días. Una
marca con el ID del último entrante evita fabricar mensajes y hace que una nueva
solicitud reaparezca.

## Technical context

- TypeScript / Next.js 15 App Router, React 19.
- MariaDB/MySQL mediante SQL parametrizado y Drizzle.
- Nueva columna nullable en `conversation`, con migración MariaDB `0018`.
- GET autenticado existente y POST en la misma ruta; aislamiento por
  `organization_id`, recalcular candidatos en servidor.
- UI React existente en `pending-attention.tsx`.
- No cambia la API pública del bot, SSE ni el árbol de respuestas automáticas.

## Decisions

1. Guardar `attention_reviewed_message_id` en la conversación y compararlo con
   el ID del último entrante, nunca con una fecha que pueda empatar con mensajes
   nuevos del mismo segundo.
2. Obtener candidatos con la consulta común del panel; selecciones y lotes llevan
   pares de conversación/mensaje. Solo se guardan candidatos que sigan pendientes
   y cuya referencia entrante no haya cambiado. Las actualizaciones son acotadas.
3. Para marcar todos, la UI obtiene una instantánea autenticada antes de pedir
   confirmación. La operación usa esa instantánea y no incluye mensajes que llegan
   durante la confirmación.
4. El panel agrupa la página por motivo y conserva el orden código, soporte,
   venta; seleccionadas filas de otras páginas nunca se infieren desde el cliente.
5. El cierre solo cambia esa referencia de revisión. No afecta al historial,
   lectura, envío, etapa, etiquetas, handoff ni habilitación del agente.

## Gates

- Revisión de migración/schema y aislamiento tenant antes de implementar.
- Verificación de tipos/lint y build de producción.
- Despliegue con migración al arranque y confirmación de health/version.

No se ejecutaron pruebas automatizadas. El despliegue se valida con el healthcheck
y la versión del servidor.

## Project structure

- `src/lib/db/schema.ts`
- `drizzle/mysql/0018_pendientes_atencion_revisados.sql`
- `drizzle/mysql/meta/_journal.json`
- `src/server/inbox/pending-attention.ts`
- `src/app/api/conversations/pending-attention/route.ts`
- `src/components/inbox/pending-attention.tsx`
- `src/lib/pending-attention.ts`
- `specs/084-pendientes-atencion-organizados/`
