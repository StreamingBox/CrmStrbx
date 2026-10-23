# Tareas — 052

## Especificación y coordinación

- [x] Definir comportamiento CRM y contrato propuesto de lote antes del código.
- [x] Implementar y documentar el contrato en la API Streaming Box.

## API Streaming Box

- [x] Añadir servicio transaccional de varios productos desde inventario.
- [x] Añadir ruta admin `POST /admin/inventory/sell`, validaciones y respuesta.
- [x] Añadir tests de atomicidad, rollback y compatibilidad individual.
- [x] Actualizar `docs/integrations/crm-api.md`.

## CRM

- [x] Adaptar cliente para una venta de lote sin retry.
- [x] Añadir carrito multi-artículo en Ventas y en el diálogo del chat.
- [x] Linkify únicamente URLs HTTP(S) en los mensajes de WhatsApp.
- [x] Añadir tests unitarios de enlaces, una sola petición de venta y la ruta API simulada.

## Verificación y publicación

- [x] Correr las pruebas, lint, typecheck y compilación de los dos proyectos.
- [ ] Crear PRs, esperar CI e integrar a `main`.
- [ ] Desplegar y verificar la API, luego desplegar CRM.
- [ ] Verificar sin ejecutar una venta real ni exponer credenciales.
