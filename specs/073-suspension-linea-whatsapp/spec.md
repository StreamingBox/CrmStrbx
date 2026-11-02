# Suspensión de una línea QR restringida

Carril ligero, escrito antes de implementar. Fecha: 2026-11-02.

## Problema

WhatsApp 3 presenta restricciones de seis horas por actividad considerada spam o
automatización. El conector QR experimental no puede garantizar la aceptación de
WhatsApp. Reiniciar la aplicación no debe reactivar una línea suspendida.

## Comportamiento y aceptación

- `WHATSAPP_WEB_SUSPENDED_ACCOUNTS` contiene IDs de cuentas QR y, opcionalmente,
  sus números internacionales separados por coma. El teléfono impide reañadir el
  número suspendido con otra identidad de cuenta cuando WhatsApp lo identifica.
  Una cuenta incluida no inicia Chromium, no genera QR ni ejecuta envíos o
  acciones sobre WhatsApp. Su estado en Ajustes es desactivado con motivo visible.
- Se rechazan también solicitudes directas de conexión sin alterar auto_connect.
- No se despachan al agente turnos de esa línea ni se envían saludos pendientes.
  Los recordatorios pendientes pasan a revisión con un motivo explícito; no se
  acumulan para un envío automático al levantar la suspensión.
- Las demás cuentas conservan su comportamiento y los datos del CRM se mantienen.
- Los estados de rechazo de sesión o bloqueo detienen todos los temporizadores y
  desactivan auto_connect persistentemente. El chequeo de salud y el evento de
  desconexión aplican la misma clasificación. Un conflicto no toma otra sesión.
- Se verifica con dobles de WhatsApp y llamadas autenticadas al CRM. Nunca se
  generan mensajes reales para probar una cuenta restringida.

## Límites y revisión constitucional

Sin migración ni cambio de contrato público: se reutilizan los estados existentes
disabled y ai_paused. No se eliminan cookies ni LocalAuth y no se alteran huellas,
proxys o identidad de navegador para eludir controles. La clasificación de WhatsApp
no expone su causa detallada al CRM; el diagnóstico distingue evidencia de hipótesis.
La suspensión contiene actividad del CRM, no levanta sanciones impuestas por Meta.
El uso automatizado estable requiere evaluar el transporte oficial y sus requisitos
para el número afectado. Se conserva aislamiento por organización, idempotencia y
secretos en el servidor. No se cambia el transporte global a las credenciales de otro
número. Restaurar QR exige decisión operativa explícita tras revisar la cuenta.
