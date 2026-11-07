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

## Resultado — 1.10.76

- Código `8e2d49494ce291e6bda8156d3fa3cdf7263c1588`, publicado en `strbx/main`
  y `strbx/feat/daily-conversation-learning`.
- Tipos y ESLint correctos; 168 archivos / 1.590 pruebas Vitest correctas,
  incluyendo la regresión QR y las pruebas existentes de normalización Meta.
  La primera ejecución paralela de pnpm encontró una carrera en sus enlaces
  locales; ESLint se ejecutó correctamente mediante su binario Node. El build
  Linux también pasó su instalación congelada, tipos, lint y compilación Next.
- Imagen `strbx-crm:release-8e2d494`; recreado únicamente `app`. Rollback:
  `strbx-crm:rollback-1.10.75-20261106-lid`. Sin migraciones nuevas ni cambios al agente.
- La salud pública devolvió `ok: true`, `version: 1.10.76`,
  `commit: 8e2d494`, `commitVerified: true`.
- Después del despliegue, la consulta real de solo lectura confirmó que el
  destinatario calculado coincide con el LID de un mensaje entrante del mismo
  chat y que `WWebJS.getChat` lo encuentra sin error. Antes del arreglo se
  reprodujo `No LID for user` con el teléfono convertido para Cloud API.
- Principal, WhatsApp 2 y WhatsApp 4 quedaron `ready`, sin errores. WhatsApp 4
  conserva `manualOnly: true` y `autoConnect: false`; se restauró una sola vez
  su sesión LocalAuth que ya estaba conectada antes del cambio, sin nuevo QR.
- No se enviaron pruebas a clientes, no se reejecutaron mensajes pendientes y
  no se borró LocalAuth. La recepción efectiva del siguiente envío normal del
  operador queda pendiente de observación; no se declara confirmada.
