# Tareas — código Netflix una vez por pedido

- [x] Definir el límite por `orderId`, compartido entre chats y suscripciones.
- [x] Definir que un fallo o resultado incierto conserve el bloqueo y escale en silencio.
- [x] Diseñar una tabla aditiva que sobreviva a la eliminación de conversaciones.
- [x] Crear y registrar la migración MariaDB 0025.
- [x] Añadir el modelo Drizzle e hidratar los bloqueos recientes existentes.
- [x] Reservar atómicamente por pedido antes de consultar Streaming Box.
- [x] Actualizar árbol de decisiones, guías y changelog.
- [x] Pasar `pnpm typecheck` y revisar el diff; no ejecutar pruebas automatizadas.
- [x] Confirmar migración MariaDB y `/api/health` en producción (`1.10.108`, `commitVerified: true`).
