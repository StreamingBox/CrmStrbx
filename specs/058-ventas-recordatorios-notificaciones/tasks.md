# Tareas — Ventas, vencimientos y notificaciones Android

- [x] T001 Agregar esquema, relaciones, índices, migración aditiva y datos-modelo.
- [x] T002 Implementar endpoint de registro idempotente de ventas y cambio de
  etapa mediante `moveLeadToStage`.
- [x] T003 Registrar la venta confirmada desde el diálogo de chat antes del envío
  de credenciales; permitir reintentar solo el registro CRM.
- [x] T004 Implementar worker de recordatorios, horario Bogotá, recuperación de
  leases y envío por la misma conversación/línea.
- [x] T005 Implementar test unitario del cálculo de fechas, línea original y deduplicación;
  agregar self-test E2E con transporte simulado.
- [x] T006 Implementar cifrado y API autenticada de tokens push, adaptador HTTP
  v1 de FCM apagado por defecto y aviso genérico para mensajes entrantes.
- [x] T007 Integrar Firebase Messaging opcional a Android, permiso de notificación
  y tap a Bandeja; compilar sin Firebase configurado.
- [x] T008 Incrementar `versionCode`, compilar con la firma local vigente,
  verificar certificado y actualizar el APK de descarga.
- [x] T009 Actualizar `.env.example`, contratos y README operativo para la
  configuración Firebase y el estado apagado.
- [ ] T010 Ejecutar typecheck, lint, tests relevantes, build, self-test local,
  instalar APK en emulador y comprobar actualización sobre la versión previa.
- [ ] T011 Revisar diff, publicar rama/PR, integrar en `main`, desplegar CRM y
  verificar migración, health, APK de producción y pantallas relevantes.
- [ ] T012 Activar y probar FCM en producción cuando estén configurados el
  proyecto Firebase Android y la credencial de servicio.

**Pendiente de entorno para T010 y T012:** aquí no hay Docker/MariaDB local,
dispositivo Android conectado ni aceleración para el emulador. El E2E está
implementado en `scripts/e2e-chat-sale-reminders.mjs` pero no se pudo ejecutar.
La VPS tampoco tiene configuración Firebase, por lo que el push real permanece
apagado hasta vincular el proyecto y su credencial de servicio.
