# 063 — Resultados de ventas confirmadas y prospectos nuevos

**Carril:** ciclo completo (añade una tabla tenant-scoped para el total confirmado por cada pedido).

> Esta especificación se redactó después de iniciar la implementación; deja por escrito el contrato de datos que debe revisarse antes del release.

## Problema

Resultados mostraba cierres manuales del embudo, pero no el precio real que
Streaming Box calcula al vender. Además, las métricas de prospectos podían
contar varias fichas para el mismo número y chats que ya existían antes del
24 de octubre de 2026.

## Comportamiento observable

- Cada pedido confirmado desde Ventas o una conversación guarda en el CRM solo
  su ID, código, total, moneda, fecha y conversación opcional. Repetir el
  registro del mismo pedido no duplica el ingreso.
- Resultados usa esos totales y la fecha seleccionada para mostrar cantidad e
  ingresos de pedidos confirmados por Streaming Box. La gráfica compara
  prospectos nuevos únicos con pedidos confirmados usando el mismo rango.
- Un número de WhatsApp es prospecto nuevo solo si su primer mensaje entrante
  conocido en el CRM es desde el 24 de octubre de 2026 y cae en el periodo
  seleccionado. Se agrupa por teléfono, incluso si hay más de una ficha.
- Chats de grupo, pruebas, contactos personales excluidos y contactos sin
  teléfono no cuentan como prospectos nuevos.
- Las etapas se siguen editando desde los detalles de la conversación; la ruta
  `/pipeline` lleva a la Bandeja y no consulta todas las conversaciones.
- El mismo control del encabezado abre y cierra los detalles del chat.
- Resultados deja de mostrar el bloque de ventanas por cerrar, mensajes y
  conversaciones caídas.
- Ventas históricas anteriores a esta versión no se inventan ni se backfillean
  desde filas que contienen credenciales. El tablero informa que el registro de
  importes empieza con los pedidos que se confirmen desde esta versión.

## Seguridad e integridad

- El registro requiere sesión CRM y rol propietario/administrador; cada lectura
  y escritura está aislada por organización.
- La llave única `(organization_id, order_id)` hace idempotente la captura.
- No se guardan nombres de usuario, correos de Streaming Box ni credenciales de
  cuentas vendidas. `total` y `currency` se validan antes de persistir.

## No incluido

- Importar automáticamente pedidos pasados desde el historial administrativo
  de Streaming Box, que contiene datos de acceso de clientes.
- Convertir monedas distintas o mezclar esos ingresos en una sola suma.
- Reemplazar la edición de etapa que existe en los detalles del chat.
