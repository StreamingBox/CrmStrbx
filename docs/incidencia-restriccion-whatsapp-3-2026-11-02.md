# Restricciones reiteradas de WhatsApp 3

Fecha: 2026-11-02. Línea afectada: +573247708187, Streaming Box.
Cuenta QR: `waweb_z2dksws5zuv4419znzy6`. Release de contención: 1.10.61.
El dueño confirmó que la cuenta se usa desde WhatsApp Business en el teléfono;
la conexión del CRM sigue siendo QR experimental, no Cloud API.

## Evidencia y límites del diagnóstico

- La captura de las 08:23 muestra una restricción de cuenta de seis horas por
  posible spam, automatización o mensajes masivos. Permite responder en chats y
  grupos existentes, pero impide iniciar chats nuevos y otras funciones.
- El CRM registró `LOGOUT` para esa misma cuenta a las 13:22:48 UTC (08:22:48
  Colombia). No registró el motivo interno de la clasificación de Meta.
- El último saliente del CRM fue manual a las 13:22:44 UTC, cuatro segundos
  antes del cierre. Entre 00:00 UTC y 13:23 UTC de ese día (19:00 del día
  anterior a 08:23 Colombia) no hubo salientes marcados como IA o saludo
  automático en esa línea. No se atribuye esta sanción a una ráfaga del bot.
- La auditoría de las 48 horas anteriores encontró 19 salientes automáticos en
  WhatsApp 3 y 70 en WhatsApp 2. El mayor minuto de salientes registrados desde el
  CRM en WhatsApp 3 tuvo cinco mensajes a dos chats; no prueba envío masivo.
  Estos registros no describen otras herramientas ni la reputación de la cuenta.
- Se agregaron mensajes por `COALESCE(wa_timestamp, created_at)`, porque los
  salientes del CRM pueden tener wa_timestamp nulo. Los mensajes importados
  como manual no permiten atribuir su envío a un proceso del CRM.
- El transporte en producción es WhatsApp Web experimental (`whatsapp-web.js`).
  La API oficial guardada corresponde a otro número, +573247707876. Su estado
  local connected no verifica la vigencia del token ni habilita WhatsApp 3.
- El chequeo de salud no trataba todos los estados de bloqueo como terminales;
  un reinicio podía reanudar una cuenta rechazada porque auto_connect seguía
  activo. Además, takeoverOnConflict estaba habilitado. Son riesgos comprobados
  en código, no causas demostradas de esta restricción.

## Contención

Se desactivó auto_connect para la cuenta afectada y se configuró
`WHATSAPP_WEB_SUSPENDED_ACCOUNTS` con ese ID y el número internacional. El release bloquea conexiones,
acciones, envíos, despachos al bot y saludos de esa cuenta. Los 113 recordatorios
pendientes encontrados deben pasar a revisión y no reanudarse acumulados. El
resto de líneas conserva su configuración. Se conservan chats, ventas, contactos
y archivos LocalAuth. No se cambian huellas, proxys ni identidades de navegador.

Los rechazos de sesión detienen temporizadores, cierran el navegador y guardan
auto_connect=false. También lo hace el chequeo de salud ante estados de bloqueo.
Un conflicto deja de tomar otra sesión. Hay registros de ciclo de vida con ID de
cuenta para poder atribuir futuras incidencias correctamente.

## Lo pendiente para volver a automatizar esta línea

La contención no levanta la restricción de Meta ni demuestra ausencia futura de
bloqueos. Se debe revisar el estado de la cuenta en la app oficial, esperar el
plazo indicado y evaluar su alta en WhatsApp Business Platform. El transporte
actual se elige globalmente, por lo que usar esta línea por Cloud API mientras
las demás siguen por QR requiere adaptar el enrutamiento por línea y validar
sus credenciales/webhook con el administrador de Meta. No cambiar el transporte
global con las credenciales del número distinto existente.

## Alternativa solicitada sin acceso a Meta (1.10.62)

El dueño confirmó que solo usa esta línea en el CRM y que WhatsApp Business del
teléfono funciona. Rechazó que el acceso a Meta fuese condición para resolver la
atención. Se prepara atención manual por QR como diagnóstico, conservando el CRM.

La revisión encontró una incompatibilidad verificable: `DefaultOptions.userAgent`
de whatsapp-web.js 1.34.7 fija Chrome 101.0.4951.67 en Mac OS X 10.14; el binario
del servidor es Chromium 156.0.8078.79 en Linux. Client.js admite `userAgent:false`
para conservar la identidad nativa, aunque index.d.ts omite ese valor. Se usa ese
modo únicamente en la línea de atención manual, junto con webVersionCache:none.
Esto corrige la configuración obsoleta; no demuestra la causa de la sanción.

También se encontraron barridos de todas las fotos al iniciar sesión, mediante
getProfilePicUrl por cada chat individual, y recuperación automática de stickers.
El modo manual omite esos barridos y la sincronización global de esa línea; los
eventos entrantes y el refresco de una conversación a petición se conservan.

Se mantiene pausa temporal hasta el 2 de noviembre de 2026, 14:25 Colombia, con
margen respecto de las seis horas mostradas en la captura. Vencer la pausa solo
habilita conectar manualmente desde Ajustes; no se abre el navegador, no se
reenvían recordatorios y no se conecta al arrancar el servidor. El operador debe
comprobar que la restricción desapareció antes de vincular. Bot, saludos y
recordatorios siguen desactivados en esa línea; permite respuestas manuales en
chats individuales iniciados por el cliente. El resto de cuentas no cambia.

Solo se respalda y retira la caché HTML de web-cache de esa cuenta, preservando
LocalAuth, cookies y mensajes. No hay rotación de identidad, proxys ni cambios de
detección de automatización. La sesión real y la no recurrencia no se declaran
verificadas hasta que el operador pueda vincular después de la restricción.

Fuentes oficiales consultadas:

- [Cuentas restringidas](https://faq.whatsapp.com/717472490411581?lang=es)
- [Aplicaciones no oficiales](https://faq.whatsapp.com/1217634902127718/)
- [Normas de mensajes](https://www.whatsapp.com/legal/messaging-guidelines?lang=es)

Validación de contención: pruebas con cliente simulado, bloqueo de rutas del CRM
sin emitir mensajes reales, salud de producción, ausencia del proceso Chromium
de la línea suspendida y revisión del estado de las otras cuentas tras desplegar.
La no recurrencia debe observarse en la cuenta; no se deduce de un build verde.
