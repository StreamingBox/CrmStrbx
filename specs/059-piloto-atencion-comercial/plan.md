# Plan: piloto de atención comercial

> Plan de implementación registrado al documentar el alcance del PR.

## Alcance técnico

1. Añadir una regla pura para normalizar teléfonos y aplicar la allowlist.
2. Usar la regla antes de crear un despacho del agente y antes de enviar la
   respuesta generada.
3. Mantener libres las respuestas del Laboratorio, que nunca se envían a
   WhatsApp.
4. Crear el perfil comercial como datos de rol y permitir cargarlo desde Ajustes
   → Agente.
5. Exponer la lista activa únicamente en la respuesta autenticada de perfil,
   mostrarla en la pantalla y documentar el nuevo código 409 en OpenAPI.
6. Pasar la allowlist por Docker Compose y documentar su configuración.

## Piloto de producción

- Configurar el teléfono entregado para la prueba en el `.env` de la VPS, sin
  guardarlo en Git.
- No encender el agente ni sobrescribir el perfil guardado durante el despliegue.
- El contacto solo tendrá respuestas automáticas cuando se conecte un cerebro,
  el administrador cargue la plantilla comercial y la atención de ese chat esté
  habilitada.
- Verificar salud y versión de la app después del despliegue. La conversación
  real queda pendiente porque hoy la VPS no tiene `BRAIN_DISPATCH_URL` ni
  `BOT_API_KEY` configurados.
