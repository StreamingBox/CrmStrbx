# Contrato — Respuestas rápidas

Todas las rutas son internas y requieren sesión autenticada.

- `GET /api/quick-replies` → `{ quickReplies: [{ id, shortcut, body, createdAt, updatedAt }] }`
- `POST /api/quick-replies` con `{ shortcut, body }` → `201 { quickReply }`; si
  el atajo ya existe en la organización, `409 shortcut_taken`.
- `PUT /api/quick-replies/:id` con `{ shortcut, body }` → `200 { quickReply }`;
  no encontrado `404`, atajo duplicado `409`.
- `DELETE /api/quick-replies/:id` → `200 { ok: true }`; no encontrado `404`.

La API no conoce ni transmite `templateId`, idioma, categoría, aprobación o
parámetros Meta. El compositor solo consume la lista para insertar texto local.
