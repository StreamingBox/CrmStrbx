# Tareas — 053

## Especificación

- [x] Declarar ciclo completo y revisar Constitución I–IX antes de implementar.
- [x] Definir alcance, migración aditiva, seguridad y contrato SSE.

## Modelo e ingesta

- [x] Añadir columnas de cita y edición a `message`; generar migración Drizzle.
- [x] Extender DTO/serialización y extraer citas en mensajes QR entrantes y
  salientes sincronizados manualmente.
- [x] Manejar `message_edit` idempotentemente y publicar `message.updated`.

## Envío y API

- [x] Implementar cita real por `Message.reply()` con guardas de tenant, hilo y
  sesión; persistir snapshot tras éxito.
- [x] Añadir endpoint de edición para texto saliente propio por QR y actualizar
  BD/evento solamente tras éxito de WhatsApp.
- [x] Rechazar explícitamente cita/edición en transportes no compatibles.

## Bandeja

- [x] Añadir acciones de responder/editar en mensaje seleccionado.
- [x] Mostrar/cancelar contexto citado o texto en edición en el compositor.
- [x] Renderizar vista previa de cita, navegación al original y marca “editado”.
- [x] Conservar borrador si falla una operación.

## Verificación y publicación

- [x] Añadir pruebas unitarias de validación y fallos de acción de WhatsApp.
- [x] Añadir guardas del self-test para rechazar citas no compatibles antes del envío.
- [x] Pasar typecheck, lint, test (1.279 pruebas) y build.
- [x] Actualizar CHANGELOG y versión de acuerdo con la guía del repo.
- [ ] Actualizar PR de la rama; desplegar solo tras pasar preflight de producción.
- [x] Dejar cualquier prueba con línea real marcada para verificación humana si no
  hay un destinatario allowlist disponible.
- [ ] Ejecutar self-test E2E en un entorno local migrado y CI tras subir la rama.
