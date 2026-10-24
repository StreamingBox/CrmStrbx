# Contratos internos — Ventas, recordatorios y dispositivos push

## `POST /api/conversations/{id}/sales`

Requiere sesión autenticada y una conversación WhatsApp de la organización.

```json
{
  "orderId": 123,
  "orderCode": "ORD-...",
  "items": [
    {
      "subscriptionId": 7901,
      "accountId": 9336,
      "platformPriceId": 21,
      "platformName": "Disney Premium",
      "durationDays": 30
    }
  ]
}
```

La ruta registra los artículos una sola vez, calcula fecha local de vencimiento
con los días del catálogo y mueve el lead asociado a Cliente. Respuesta:

```json
{
  "ok": true,
  "registered": 1,
  "leadMoved": true,
  "reminders": [{ "subscriptionId": 7901, "remindOn": "2026-11-14", "expiresOn": "2026-11-17" }]
}
```

La respuesta no incluye contenido del mensaje ni datos de la cuenta externa.
Repetir la misma solicitud no crea recordatorios duplicados. Internamente se
conserva el ID de la línea que recibió el chat; si deja de estar disponible o
cambia antes del vencimiento, el worker pone el aviso en revisión y no lo manda
por otra línea.

La ruta responde `200` y nunca devuelve datos de la cuenta externa.

## `POST /api/notifications/devices`

Requiere sesión autenticada. Body `{ "token": "<FCM token>" }`. Upsert
idempotente; respuesta `204` sin reflejar el token.

## Conector FCM

- Desactivado por defecto; `ANDROID_PUSH=on` y `FCM_SERVICE_ACCOUNT_JSON_BASE64`
  válidos son necesarios para enviar.
- El Android necesita `FIREBASE_API_KEY`, `FIREBASE_APP_ID`,
  `FIREBASE_PROJECT_ID` y `FIREBASE_SENDER_ID` (o `google-services.json` en una
  compilación configurada) para registrar el token. Ninguna clave privada
  se incluye en la APK.
- Tokens inválidos que Google declare no registrados se desactivan localmente.
- Los mensajes usan cuerpo genérico y solo datos de navegación no sensibles.
