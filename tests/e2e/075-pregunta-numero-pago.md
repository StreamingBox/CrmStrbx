# Pregunta por número de pago — solo sandbox

Ejecutar el bundle de `scripts/e2e-payment-destination.ts` dentro del contenedor
CRM, contra el agente instalado. No inicia Laboratorio ni llama al proveedor de
IA. Usa el perfil y atajos aprobados, contactos sintéticos archivados e `is_test`;
el sandbox excluye el transporte real de WhatsApp.

1. Saludo → una respuesta, conservando IA activa.
2. «Netflix / Por favor» → texto exacto de `/netflix`.
3. «Sí por favor» → texto exacto de `/proceso`.
4. «A qué número ?» → texto exacto de `/pago`; IA pausada y handoff al dueño.
   Solo cuatro salientes en toda la conversación.
5. En otra conversación sin oferta/proceso, «¿A qué número?» no envía texto y
   deja la atención al dueño.
6. En ambos caminos, notificar olvido al agente y eliminar solo los contactos
   sintéticos creados. Las pruebas unitarias cubren variantes de redacción,
   soporte, pagos enviados y plantillas ausentes/ambiguas.
