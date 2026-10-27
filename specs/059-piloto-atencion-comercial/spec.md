# Piloto de atención comercial por WhatsApp

> **Documento registrado después de la implementación inicial.** El alcance
> refleja el trabajo preparado para el piloto y queda sujeto a revisión en el
> PR; no pretende atribuir decisiones de diseño previas al código.

## Problema

El flujo de NotiFace describe atención comercial por Facebook Marketplace y
Telegram. Strbx CRM atiende WhatsApp y ya puede pasar mensajes a un agente
externo, pero no ofrece un perfil comercial dedicado ni una forma segura de
limitar una prueba a un teléfono.

## Comportamiento observable

- El administrador puede cargar el perfil **Asistente comercial** desde Ajustes
  → Agente sin cambiar automáticamente el agente actual.
- El perfil consulta solo la información y los precios del conocimiento del
  CRM. No inventa precios, stock, duración, garantía ni combos.
- Si el primer mensaje pregunta si sigue disponible e incluye un enlace de
  Facebook Marketplace, el agente usa el saludo configurado y pregunta qué
  plataforma o producto busca; el enlace no cuenta como selección de producto.
  Si el texto nombra explícitamente el producto, responde sobre ese producto.
- La regla del enlace se agrega al perfil comercial también al leer perfiles
  ya guardados, sin exigir volver a cargar el preset.
- Preguntas de pago, comprobantes, reclamos, excepciones y entrega de cuentas se
  escalan al dueño. El agente no confirma pagos, no marca ventas ni entrega
  credenciales.
- Después de informar el proceso de compra, si el cliente solicita los medios
  de pago o dice que va a pagar por Daviplata, se envía la respuesta rápida
  `/pago`; luego la conversación pasa al dueño para revisar el pago.
- `AGENT_AUTO_REPLY_ALLOWLIST` puede limitar despacho y envío automático a
  teléfonos concretos. Con lista configurada, otros números, grupos y canales
  distintos de WhatsApp se quedan en atención manual.
- La restricción también se comprueba al enviar, para detener mensajes
  pendientes o intentos directos del agente fuera del piloto.
- Una lista vacía o ausente conserva el comportamiento previo; una lista no
  vacía pero inválida bloquea todos los destinos.
- La lista activa se muestra en Ajustes → Agente.

## Criterios de aceptación

- El número permitido, con teléfono normalizado o identidad WhatsApp `@c.us`,
  puede recibir un despacho.
- Un número distinto, un grupo, una identidad BSUID y cualquier otro canal no
  se despachan cuando la lista está activa.
- El endpoint de envío del agente rechaza destinos fuera de la lista con
  `409 outside_test_allowlist`.
- El Laboratorio sigue guardando respuestas simuladas sin tocar WhatsApp real.
- El perfil comercial usa solo las herramientas `ficha` y `escalar`.
- Las pruebas unitarias, typecheck, lint y build pasan.
- La prueba conversacional en WhatsApp queda pendiente hasta que exista un
  cerebro conectado y disponible.

## Decisiones y fuera de alcance

- La allowlist es configuración de despliegue, no una tabla ni un campo por
  contacto; no necesita migración.
- La plantilla no crea ventas, no valida pagos ni entrega inventario.
- NotiFace sigue atendiendo Facebook Marketplace; este piloto adapta sus reglas
  comerciales al CRM y no conecta el ejecutable de NotiFace como cerebro.
- No se envía un mensaje de prueba desde el CRM sin un mensaje entrante real del
  teléfono permitido.
