# Contrato de lote de venta para el CRM

**Estado:** implementado en la rama API del feature 052; pendiente de integrar y desplegar en producción.

Base: `https://strbx.com.co/api`. Todas las llamadas usan cookies seguras con
`credentials: "include"`; el backend vuelve a exigir rol `admin`.

## `POST /admin/inventory/sell`

```json
{
  "userId": 57,
  "items": [
    { "accountId": 9336, "platformPriceId": 21 },
    { "accountId": 9352, "platformPriceId": 38 }
  ]
}
```

- `items`: 1–10 selecciones. Cada `accountId` debe ser distinto.
- Cada cuenta debe seguir `available`, no estar vencida, y ser directa o
  equivalencia activa del `platformPriceId` solicitado.
- Los precios y plataformas deben seguir activos y todos en la moneda de la
  wallet del usuario. El servidor calcula el total; nunca confía en importes del
  navegador.
- La operación completa se confirma o revierte como unidad.
- No se reintenta automáticamente ante 401/5xx/timeout.

Respuesta 201 (campos sensibles solo después de completar el cobro):

```json
{
  "ok": true,
  "orderId": 123,
  "orderCode": "ORD-...",
  "total": 22600,
  "currency": "COP",
  "newBalance": 74000,
  "items": [
    {
      "subscriptionId": 7901,
      "platformPriceId": 21,
      "purchasedPlatformId": 8,
      "purchasedPlatformName": "Disney Premium",
      "deliveredPlatformId": 8,
      "deliveredPlatformName": "Disney Premium",
      "usedFallback": false
    }
  ],
  "deliveryMessage": "..."
}
```

Errores de validación (400), autorización (401/403), recurso no vigente
(404/409) o saldo insuficiente (402) no deben crear pedido, cambiar inventario
ni debitar la wallet. El error 5xx no se reintenta porque el cliente debe
considerar incierto el resultado y comprobar Pedidos.
