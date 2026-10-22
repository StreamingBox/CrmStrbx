# Tasks: contactos secuenciales y respuestas por WhatsApp Web

- [x] Actualizar esquema Drizzle con contador por organización y número único por contacto.
- [x] Generar migración aditiva y backfill cronológico; revisar snapshot/journal.
- [x] Crear utilidades de reserva atómica y aplicar a todos los caminos de alta de contactos.
- [x] Incorporar parsing de país y serializar consecutivo/bandera en contactos y conversaciones.
- [x] Mostrar `Cliente #......` y bandera en directorio, bandeja, encabezado y detalles sin perder el nombre original.
- [x] Guardar tarjetas compartidas, reutilizar contactos existentes y enviar vCard en WhatsApp Web.
- [x] Ocultar contador y bloqueos de ventana solo para WhatsApp Web; conservar reglas Cloud API y de otros canales.
- [x] Revisar tipos, lint y build.
- [ ] Confirmar el comportamiento visible en la instancia publicada con WhatsApp Web y Cloud API.
- [x] Documentar que WhatsApp Web admite una sesión escaneada por instancia.
