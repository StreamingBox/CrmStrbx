# Envío QR: No LID for user — 6 de noviembre de 2026

Carril exento: corrección del destinatario de un envío existente, sin nueva
función, migración ni cambio de contrato público. Declarado antes del código.

## Diagnóstico reproducido

La conversación Cliente #001104 pertenece a la línea principal y conserva una
identidad `@lid` válida. La consulta de solo lectura a la sesión vinculada
encuentra tanto esa identidad como el JID del teléfono original. Al aplicar al
teléfono argentino la conversión de salida de Cloud API —quitar el 9 de 549—,
la misma consulta reproduce exactamente `No LID for user`.

`inbox/send.ts` priorizaba el teléfono sobre el LID y aplicaba
`normalizeRecipient`, que es específico de Cloud API, también al transporte QR.
El destinatario modificado ya no coincide con la identidad recibida ni con la
caché de esa sesión. No es una contraseña incorrecta ni una prueba de bloqueo.

## Corrección y verificación prevista

- QR usa el LID/JID explícito del contacto; si solo tiene teléfono, conserva el
  número de WhatsApp, sin quitar el troncal argentino de Cloud API.
- Meta conserva su normalización actual. Los grupos conservan el JID y la
  comprobación de pertenencia a la sesión.
- Se conserva la línea de la conversación y todas las guardas de organización,
  suspensión, atención manual y ausencia. No se añaden reenvíos automáticos.
- Regresión con identidad LID y teléfono argentino, identidad telefónica,
  números sin LID y transporte QR simulado. Tipos, lint, tests y build.
- Verificar en la sesión real que el destinatario calculado coincide con el LID
  del entrante y que WhatsApp encuentra el chat. Sin envíos a clientes como prueba.

La entrega efectiva al cliente no se simula como confirmada: se comprueba la
resolución real y un único envío con transporte simulado.
