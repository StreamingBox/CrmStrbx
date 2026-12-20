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
# Comparación de eventos observados

Con las líneas 2 y 4 vinculadas en observación, ejecuta desde una estación con acceso SSH y a la base del CRM.

```bash
node scripts/whatsapp-comparar-observacion.mjs
```

El script compara huellas de identificadores, dirección y tipo de chat desde el inicio del contenedor. Solo imprime recuentos. Los eventos de protocolo y las diferencias de tiempo entre ambos sistemas requieren revisión adicional. La auditoría conserva hasta 2000 eventos por línea y señala si la muestra está incompleta.

El modo de observación mantiene deshabilitados los envíos y no escribe mensajes en el CRM. El conector actual en modo activo omite grupos y mensajes propios. Antes de cambiar las líneas comerciales hay que integrar y validar esas funciones, los adjuntos, las citas, los estados y la recuperación de sesión. Los chats existentes permanecen en MariaDB y sus archivos en el almacenamiento del CRM.
