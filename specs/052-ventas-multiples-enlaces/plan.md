# Plan — 052 Venta de varias plataformas y enlaces tocables

## Repositorios y carril

- `CrmStrbx`: carrito efímero en la pantalla Ventas y el diálogo de chat;
  enlace seguro para texto entrante; adaptador de lote. Sin cambio de modelo.
- `pagv3strbx`: ruta administrativa nueva y venta de inventario transaccional
  en lote; contrato documentado en `docs/integrations/crm-api.md`. Sin
  migración: `orders` y `order_items` ya representan relaciones uno-a-varios.
- Ciclo completo requerido porque la integración cambia un contrato publicado.

## Diseño

1. Añadir `POST /admin/inventory/sell`, con `userId` y entre 1 y 10 `items`,
   cada uno con `accountId` y `platformPriceId`. La ruta exige admin y usa el ID
   autenticado como `adminUserId`; conserva intacto
   `POST /admin/inventory/:id/sell`.
2. La operación nueva bloquea las cuentas por ID ascendente, valida cada cuenta
   disponible/no vencida, plan activo, moneda común y equivalencia permitida,
   y bloquea la wallet una vez. En una transacción crea un pedido, suscripciones
   y líneas, genera credenciales por suscripción, asigna las cuentas, descuenta
   el total una sola vez y encola una notificación de pedido. Cualquier fallo
   revierte todo.
3. Reutilizar `buildDeliveryMessage` con todas las líneas, y devolver resumen de
   pedido, total, saldo, resultados por artículo y texto completo de entrega.
   Las credenciales solo aparecen en la respuesta de la venta confirmada.
4. En CRM, agregar un artículo al carrito solo con inventario confirmado. Cambiar
   de plataforma no borra artículos existentes. Evitar duplicar la misma cuenta
   en el cliente y validar de nuevo en la API. Mostrar detalle/total y confirmar
   el lote una vez.
5. Mantener las guardas existentes de ventana/destino de WhatsApp y el flujo de
   recuperación ante resultados inciertos. La escritura de lote tampoco tiene
   reintento automático.
6. Extender el parser seguro de WhatsApp con enlaces absolutos HTTP(S), sin
   convertir enlaces Markdown en HTML, y añadir cobertura para puntuación y
   esquemas inseguros.

## Compatibilidad y recuperación

- Las rutas/consumidores existentes siguen usando la operación individual.
- No hay migraciones ni cambios destructivos de datos.
- Publicar primero la API y comprobar salud y respuesta del nuevo endpoint con
  autorización/validación no mutante; después publicar el CRM y probar la UI.
- La prueba de venta real está excluida. Usar mocks en CI; en producción no
  enviar POST de venta de prueba ni revelar credenciales.

## Verificación

- API: tests de atomicidad total/parcial fallida, validación de duplicados,
  moneda/saldo, ruta admin y respuesta multi-item; `npm run check` y
  `npm test`.
- CRM: tests parser/linkify, adaptador de lote sin retry, carrito y errores;
  `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
- Browser: ejercicio con API simulada de dos plataformas, confirmar una sola
  llamada y ver el texto combinado; abrir una URL segura y comprobar que una URL
  `javascript:` no se convierte en ancla.
- Producción: API y CRM deben reportar los SHA nuevos; descarga/GET del CRM y
  login permanecen sanos. No ejecutar una venta real para validar el deploy.
