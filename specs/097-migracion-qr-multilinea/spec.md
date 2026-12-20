# Migración de líneas QR sin Chromium

Carril ligero. Se amplía el adaptador interno de WhatsApp sin cambiar las tablas ni los contratos públicos del CRM.

## Comportamiento

- Las líneas 2 y 4 conservan su cuenta, conversaciones, mensajes, archivos y controles de automatización. Cada respuesta sale por su línea original.
- Se reciben mensajes directos y grupales, incluidos los enviados desde el teléfono, con sus adjuntos y citas. Los reintentos no duplican mensajes ni disparan respuestas históricas.
- El estado de conexión corresponde a la identidad esperada. Una línea caída no se presenta como lista y sus envíos se conservan para revisión.
- El cambio se realiza por línea con respaldo y posibilidad de volver al dispositivo Chromium conservado.

## Verificación

Probar identidad, idempotencia, mensajes, archivos, grupos, estados y recuperación antes de habilitar el envío. Comparar registros de la bandeja con la sesión nueva y conservar los perfiles anteriores. Los historiales no disponibles en el teléfono permanecen en el CRM.
