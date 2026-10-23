# Tareas — 043 Grupos en WhatsApp Web

- [X] Añadir `contact.isGroup` y `message.senderName` al esquema, serializadores y DTOs.
- [X] Generar y revisar migración MySQL aditiva sobre las migraciones locales existentes.
- [X] Ingerir mensajes entrantes y manuales de grupo por JID, con nombre del grupo y autor.
- [X] No asignar consecutivo/lead ni despacho IA a grupos; ocultarlos del directorio de contactos.
- [X] Enrutar texto y multimedia al JID de grupo por la misma sesión QR.
- [X] Añadir filtros separados Chats/Grupos, distintivo y nombre del remitente en la bandeja.
- [X] Cubrir JID, ruteo, filtros, bloqueo de respuestas automáticas y regresiones 1:1 con pruebas.
- [X] Ejecutar `pnpm typecheck`, `pnpm lint`, `pnpm test` (1,183) y `pnpm build`.
- [ ] Probar en UI/mensajería real la recepción y respuesta individual/grupal; marcar pendiente si falta BD/sesión local.
