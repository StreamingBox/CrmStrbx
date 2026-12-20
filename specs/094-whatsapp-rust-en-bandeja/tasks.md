# Tareas — Línea WhatsApp Rust desde la Bandeja

Actualización 1.10.140: recibir adjuntos individuales, mostrar su estado,
entregar los archivos disponibles al agente bajo las reglas existentes.

## Especificación y persistencia

- [x] T001 Revisar árbol de conversaciones y documentar reglas/alcance.
- [x] T002 Añadir plan, tareas y contrato del piloto.
- [x] T003 Añadir `connector` con default web, generar y revisar migración.
- [x] T004 Actualizar regla canónica del árbol y diario de cambios.

## Servicio Rust

- [x] T005 Exponer control autenticado de conexión, QR, estado, parada y texto.
- [x] T006 Validar el teléfono fijo, guardar la sesión SQLCipher y recuperar conexión.
- [x] T007 Entregar entrantes de texto al CRM con hook durable e idempotencia.
- [x] T008 Añadir healthcheck, límites, usuario sin privilegios y volumen al Compose.

## Integración CRM

- [x] T009 Agregar cliente interno con timeout, bearer y errores seguros.
- [x] T010 Agregar ruta autenticada por secreto para ingesta Rust.
- [x] T011 Crear/recuperar la fila de la línea y API de estado/conectar/desconectar.
- [x] T012 Mostrar tarjeta de conexión Rust en Configuración → WhatsApp, separada de Chromium.
- [x] T013 Omitir IA, saludos, códigos y demás automatizaciones en mensajes Rust.
- [x] T014 Enrutar texto manual por el conector Rust asociado a la conversación.
- [x] T015 Bloquear media y acciones no compatibles con la línea piloto.

## Verificación y operación

- [ ] T016 Pruebas de la política, selección de transporte, identidad y rutas.
- [ ] T017 Ejecutar typecheck, lint, tests, build, Rust y validación Compose.
- [x] T018 Actualizar versión, CHANGELOG, `.env.example`, README y guía VPS.
- [ ] T019 Desplegar servicio y CRM con respaldo y apagado inicial controlado.
- [ ] T020 Prueba en vivo pendiente: QR real, entrante, respuesta y reconexión confirmados en ambos teléfonos.
