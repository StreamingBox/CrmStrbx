# 052 — Venta de varias plataformas y enlaces tocables

**Carril:** ciclo completo — la operación necesita un contrato nuevo de venta
por lote en la API externa de Streaming Box. No cambia el esquema de la base
del CRM ni de Streaming Box.

## Problema

Desde el CRM solo se puede vender una cuenta por operación, lo que obliga a
repetir la venta para cada plataforma y crea pedidos/cobros separados. Además,
los enlaces de credenciales que llegan dentro de los mensajes de WhatsApp se
ven como texto plano y no se pueden abrir tocándolos.

## Comportamiento observable

- En Ventas y en la venta iniciada desde un chat, el operador puede agregar
  varios artículos; cada uno conserva plataforma, plan/precio y cuenta de
  inventario seleccionada. Se pueden combinar distintas plataformas y planes.
- No se puede agregar dos veces la misma cuenta de inventario. Cada artículo
  requiere stock positivo confirmado, un precio activo en la moneda del usuario
  y una cuenta compatible directa o por equivalencia activa.
- La vista previa presenta todos los artículos, el destinatario cuando existe,
  el total y el saldo que informa Streaming Box. Una sola confirmación envía un
  único pedido atómico: o se venden todas las cuentas y se cobra el total una
  vez, o no se registra ningún artículo ni débito.
- El pedido genera una entrega combinada. En la venta desde chat, el CRM intenta
  enviar ese texto completo a la conversación una sola vez; en Ventas permite
  revelar/copiar el texto como hasta ahora. Un resultado incierto no se reintenta
  automáticamente y bloquea una segunda venta hasta que el operador lo revise.
- Las ventas de un solo artículo siguen funcionando sin cambiar la ruta ni la
  respuesta actuales.
- En los mensajes, solo las URL absolutas `http://` o `https://` se convierten
  en enlaces; se conserva el texto y la puntuación externa, y se abren en una
  pestaña segura. No se interpretan HTML ni esquemas como `javascript:`.

## Fuera de alcance

- Cobrar varios pedidos secuenciales o dejar parcialmente vendido un carrito.
- Cambiar la API de WhatsApp, enviar enlaces por fuera del mensaje original,
  crear usuarios de Streaming Box por teléfono o cambiar los mensajes ya
  guardados.
- Introducir una tabla de carrito persistente o una migración de base de datos.

## Criterios de aceptación

1. Se pueden agregar al menos dos artículos de plataformas diferentes y verlos
   juntos antes de confirmar.
2. El cliente API manda todos los pares `{ accountId, platformPriceId }` en una
   sola petición de escritura y nunca reintenta esa petición.
3. La API valida permisos, moneda, plan, equivalencias, vencimiento y stock bajo
   bloqueo transaccional; las cuentas duplicadas o un saldo insuficiente dejan
   el pedido y la billetera sin cambios.
4. Un caso exitoso crea un solo código/pedido con un artículo por selección,
   asigna una cuenta por artículo, descuenta el total en un movimiento y devuelve
   un único mensaje con todas las credenciales.
5. URLs HTTP(S) en mensajes renderizados son enlaces seguros y se distinguen del
   resto del texto; las URL con esquema no permitido siguen siendo texto plano.
6. Los tests y comprobaciones de ambos repositorios pasan; la ruta antigua de
   venta individual conserva compatibilidad.
