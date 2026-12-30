# 094 — Línea WhatsApp Rust desde la Bandeja

## Estado vigente — línea de operación normal (CRM 1.11.37)

La línea +57 324 776 0836 dejó de operar con las restricciones de la prueba inicial. Conserva su ID interno para mantener el historial existente y usa el flujo normal de la Bandeja: automatizaciones configuradas, mensajes entrantes y salientes, grupos, archivos de hasta 16 MiB, ubicaciones, contactos, reacciones, lectura y respuestas citadas. El servicio inicia la sesión persistente al arrancar; si WhatsApp pide una nueva vinculación, Configuración muestra el QR.

Las secciones iniciales de este documento registran el alcance histórico de la primera prueba. Sus límites de texto individual, atención manual y conexión a demanda ya no describen el comportamiento vigente.

## Ampliación 1.10.140

El piloto recibe y presenta imágenes, audios, videos, documentos y stickers
individuales de hasta 16 MiB. Los archivos disponibles se entregan al
agente por el acceso protegido del CRM. Los que exceden el límite quedan para
revisión humana y se muestran con el motivo. La actualización
requiere recrear el servicio Rust preservando su sesión cifrada. Permite enviar
imágenes, audios, videos y documentos de hasta 16 MiB; las citas, stickers
salientes y otras acciones no implementadas siguen pendientes.

Carril: ciclo completo (migración de `whatsapp_web_account` y rutas internas nuevas).

## Problema

El piloto `whatsapp-rust` funciona aparte por terminal. La línea nueva +57 324 776 0836 no aparece en el CRM y no puede recibir ni enviar respuestas desde la Bandeja.

## Resultado

- Configuración → WhatsApp ofrece una acción separada para conectar la línea piloto sin Chromium, sin cambiar las sesiones existentes.
- El operador escanea el QR en el teléfono. El CRM muestra el estado y el número verificado; solo acepta +57 324 776 0836.
- Los mensajes directos de texto entrantes aparecen en la Bandeja y se asocian a la sesión Rust.
- El operador puede responder texto desde la conversación. El envío usa la misma sesión que recibió el mensaje.
- La sesión se conserva cifrada y puede reconectarse tras reiniciar el servicio.
- La línea siempre queda en atención manual: no recibe respuestas de IA, saludo de Marketplace, códigos, recordatorios ni mensajes iniciados por el CRM. Solo se responde un chat individual que ya escribió.
- El tráfico de control y recepción entre el CRM y el servicio Rust queda en la red interna Docker y requiere un secreto compartido; no se publican puertos.

## Criterios de aceptación

1. Las líneas Web/Chromium actuales conservan su flujo y sus datos con `connector = web` por defecto.
2. Un administrador conecta desde la página, ve el QR y el número conectado coincide exactamente con el teléfono piloto; cualquier otro número detiene la vinculación.
3. Un texto de un chat individual aparece una sola vez en la conversación de esa línea, incluso si el servicio o WhatsApp reintenta la entrega.
4. Una respuesta manual desde la Bandeja llega desde +57 324 776 0836 y queda guardada como enviada; no se enruta por Chromium ni por otra línea.
5. Mensajes de grupo, estados, mensajes propios y tipos distintos de texto no crean conversaciones ni inician automatizaciones.
6. Las rutas internas rechazan token ausente/incorrecto, cuenta de otra organización, líneas distintas del número permitido, y llamadas no autenticadas a enviar.
7. Detener o perder el sidecar muestra el estado/error en Configuración sin afectar la Bandeja ni las líneas existentes.

## Fuera de alcance

- IA, saludos, recordatorios, códigos y cualquier otro envío automático desde esta línea.
- Grupos, multimedia, citas, edición, sincronización del historial anterior y sincronización de mensajes enviados desde el teléfono.
- Migrar o reemplazar las sesiones Chromium existentes.
- Una interfaz genérica para agregar varias líneas Rust: este piloto fija el número indicado por el propietario.

## Riesgo aceptado

`whatsapp-rust` implementa un transporte no oficial. El flujo requiere validación manual con el teléfono real y WhatsApp puede cerrar o restringir la sesión. Esta entrega no promete paridad de multimedia ni una sustitución general de Chromium.
