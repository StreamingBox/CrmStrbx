# Contrato — 042 Etiquetas de conversaciones

Todas las rutas requieren sesión autenticada y acotan datos con la organización
de la sesión.

- `GET /api/conversation-tags` → `{ tags: [{ id, name, color }] }`.
- `POST /api/conversation-tags` con `{ name, color }` → `201 { tag }`;
  nombre/color inválidos `422`; nombre repetido `409 tag_exists`.
- `PUT /api/conversations/:id/tags` con `{ tagIds: string[] }` reemplaza en una
  sola operación las asignaciones y responde `{ tags }`; conversación
  inexistente `404`; cualquier etiqueta fuera de la organización `422`.

El DTO interno `ConversationDto` añade `tags: { id, name, color }[]`. Las
etiquetas nunca se incluyen en mensajes enviados, webhooks ni `/api/bot/*`.
