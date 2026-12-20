# Preparación de WhatsApp 2 y 4 sin Chromium

La observación crea dispositivos vinculados independientes. Las sesiones
Chromium existentes y los identificadores de cuenta del CRM se conservan.
WhatsApp puede limitar la cantidad de dispositivos vinculados. Si solicita
desvincular uno existente, se debe detener la vinculación.

Los servicios de `compose-observacion.yml` tienen almacenamiento SQLCipher
separado y puertos accesibles únicamente desde el servidor. La modalidad
de observación bloquea envíos y no escribe mensajes al CRM. Su contador
solo indica eventos recibidos por el dispositivo y no demuestra que el
historial esté sincronizado.

El panel privado se inicia con `node scripts/whatsapp-observacion-qr.mjs`
desde un equipo con acceso SSH autorizado. La URL local permite generar los
QR. Cada QR debe escanearse desde el teléfono de su propia línea.

## Condiciones antes del cambio definitivo

- Respaldar la base, los adjuntos y las sesiones existentes. Conservar las
  cuentas y los identificadores de conversación y mensaje del CRM.
- Verificar recepción, envío, adjuntos, grupos, mensajes del teléfono,
  respuestas citadas, reacciones, ediciones, eliminaciones y estados de entrega.
- Integrar el transporte con la cuenta original y conciliar identificadores
  para evitar duplicados al cambiar de dispositivo. Validar los controles
  humanos, Irene y los recordatorios por cada línea.
- Cambiar una línea por vez únicamente después de comprobar esas funciones.
  Mantener el dispositivo Chromium vinculado y su perfil intacto para volver
  atrás si falla la verificación.

El conector actual del CRM solo admite la línea piloto. La observación por sí
sola no habilita las dos líneas nuevas para atención en la bandeja.
