# Tarifas centralizadas y combos

Carril completo: nueva tabla de catálogo por organización y campo aditivo en
`GET /api/bot/profile`. Solicitud del propietario, 2026-11-07.

## Comportamiento y aceptación

- Ajustes → Plataformas y precios permite agregar plataformas, editar nombre,
  alias, tarifa COP entera, duración y activar/desactivar. Solo dueño/admin escribe.
- Una plataforma corresponde a un atajo único. Su respuesta rápida conserva el
  texto aprobado y usa `{{precio}}`, `{{dias}}` y opcionalmente `{{plataforma}}`.
- El editor muestra la plantilla; el compositor y el agente reciben el texto con
  valores actuales del catálogo. Las tarifas no se extraen del historial.
- La importación explícita conserva únicamente tarifas inequívocas ya aprobadas
  de respuestas rápidas; no sustituye configuraciones existentes.
- Dos a diez plataformas concretas se cotizan sumando enteros COP del catálogo.
  Netflix 15.000 + Prime Video 9.000 = 24.000 por 30 días. Sin descuento implícito.
- Una pregunta general por combos recibe /combos con hasta tres pares de ejemplo
  calculados. El atajo manual muestra los mismos totales vigentes.
- Falta de tarifa, plataforma inactiva, ambigüedad o fallo al consultar precios:
  silencio y atención humana. No se emite una cotización parcial.
- Repetir el mismo combo no duplica la respuesta. Una combinación nueva incluye
  todas las plataformas solicitadas. Soporte, reventa y pagos conservan prioridad.
- El agente comercial relee el perfil antes de cada turno; un fallo no permite
  reutilizar tarifas del último perfil. No llama al modelo para sumar.

## Modelo / contrato

`commercial_platform`: id, organization_id, name, shortcut, aliases JSON,
price_cop INT, duration_days INT, enabled BOOL, created_at, updated_at;
índice único organization_id + shortcut. `platformPrices` es un campo aditivo
del perfil: `{key,name,aliases,priceCop,durationDays,enabled}[]`. Clientes anteriores
pueden ignorarlo; sin él se conservan respuestas individuales previas.

No cambia inventario, precio de compra de la API de ventas ni saldo del dueño.
Estas son tarifas comerciales enviadas al cliente.
