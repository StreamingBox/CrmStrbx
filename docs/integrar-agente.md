# Integrar un agente externo (opcional)

Strbx CRM funciona sin agente: el equipo puede gestionar y responder desde la
bandeja. Si conectas un servicio de automatización, este se ejecuta aparte y
se comunica con el CRM mediante la API de integración. No necesita acceso
directo a MariaDB ni a los tokens de WhatsApp.

## Configuración

Para instalar el agente compatible Nea en esta VPS y probar con la IA ya
configurada, sigue [el piloto de Nea](../deploy/vps/crm/AGENT.md). La dirección
interna del agente la crea ese despliegue; no se obtiene del panel de MWAPI.

1. Genera una llave privada para `BOT_API_KEY` con `openssl rand -hex 32` y
   guárdala en el entorno del CRM y del agente. No la subas a Git.
2. Configura `BRAIN_HEALTH_URL` con la dirección interna del endpoint `/health`
   del agente, por ejemplo `http://agente:8000/health` si ambos servicios
   comparten una red Docker.
3. Si el agente recibirá los turnos que el CRM le envíe, configura
   `BRAIN_DISPATCH_URL` con el endpoint de despacho que implemente ese agente,
   por ejemplo `http://agente:8000/dispatch`.
4. En Strbx CRM, configura y prueba el agente en **Ajustes → Agente**; enciende
   la atención automática solo cuando el estado indique que está disponible.

Para un piloto comercial, carga **Asistente comercial** en Ajustes → Agente.
Usa solo precios y respuestas presentes en el conocimiento del CRM; comprobantes,
pagos, entregas, credenciales, reclamos y datos no configurados se escalan al
dueño. No registra ventas ni confirma pagos.

Para restringir la atención automática a teléfonos de prueba, configura
`AGENT_AUTO_REPLY_ALLOWLIST` en el entorno del CRM con números separados por
comas (por ejemplo, formato internacional sin `+`). La restricción se aplica
tanto al despacho como a la salida de mensajes del agente. Los otros chats se
mantienen para atención manual. Vacía o ausente conserva el comportamiento
anterior.

El CRM firma los despachos con HMAC-SHA256. El agente debe validar la firma y
responder usando las rutas de `POST /api/bot/*` con `BOT_API_KEY`. También
puede consultar el contexto y los adjuntos por las rutas documentadas. La
especificación completa está en [docs/openapi.json](openapi.json) y en la
instancia, en `GET /api/bot/openapi.json`.

## Seguridad y datos

- Usa una llave distinta por entorno y rótala si se expone.
- No compartas con el agente `DATABASE_URL`, `ENCRYPTION_KEY` ni credenciales
  de Meta/WhatsApp; solo requiere `BOT_API_KEY` y las rutas necesarias.
- El agente recibe datos de conversaciones y contactos: limita su acceso,
  retención y registros a lo estrictamente necesario.
- Esta integración es opcional y separada de WhatsApp Web por QR. Sin agente,
  la bandeja manual sigue funcionando.
