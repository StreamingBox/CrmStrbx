# Atención manual de una línea QR sin depender de Meta

Carril ligero, previo a implementar. Fecha: 2026-11-02.

## Problema

Suspender permanentemente WhatsApp 3 impide atender por el CRM; el dueño no
tiene acceso a WhatsApp Manager. El teléfono funciona y el problema aparece
al usar el conector. No está demostrada la causa interna de las sanciones.

## Comportamiento verificable

- `WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS` selecciona cuentas por ID y teléfono.
  Permite recibir y responder manualmente en conversaciones individuales con
  mensaje entrante previo. Rechaza iniciar conversaciones o automatizar mensajes.
- El bot, el saludo y los recordatorios se mantienen detenidos para esa línea,
  incluso al terminar una pausa temporal. No se reenvían trabajos acumulados.
- Las conexiones de atención manual solo se inician por acción del operador,
  no al arrancar el servidor ni tras un fallo de sesión.
- No se barre el historial, las fotos ni los stickers al conectar esa línea;
  se conservan los eventos entrantes y la actualización de un chat a petición.
  La sincronización global omite esa línea para evitar barridos involuntarios.
- Se permite una pausa hasta `WHATSAPP_WEB_SUSPENDED_UNTIL`, con ISO y zona
  horaria explícita. Su vencimiento habilita el botón de conexión, no inicia
  Chromium ni genera mensajes. Fecha ausente/inválida mantiene la suspensión.
- En Ajustes se muestra el modo manual y el motivo/hora de la pausa. El operador
  debe comprobar que WhatsApp Business ya permite vincular antes de escanear.
- Para esa sesión se retira el User-Agent fijo Chrome 101/Mac que la librería
  impone sobre Chromium 156/Linux. Se usa la identidad real del navegador y la
  versión actual de WhatsApp Web sin caché HTML de versiones antiguas. No se
  cambian identidades al azar, proxys ni mecanismos de detección de automatización.
- LocalAuth, cookies, chats y CRM se conservan. Las otras líneas siguen igual.

## Verificación y límites

Sin migración ni contrato externo nuevo; se reutilizan los 409 existentes.
Aislamiento por organización y envío por línea original siguen siendo obligatorios.
Pruebas con cliente simulado demuestran recepción habilitada, bloqueo de bot,
envíos manuales permitidos y rechazo de inicio de chats. La cuenta real no se
vincula durante la restricción ni se le envían mensajes de prueba a clientes.
El estado tras vincular y la no recurrencia de la sanción quedan pendientes de
observar con el operador. El modo manual es una medida de diagnóstico y reducción
de actividad, no una garantía contra restricciones del conector no oficial.
