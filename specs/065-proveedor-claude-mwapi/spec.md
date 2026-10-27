# 065 — Configurar Claude por MWAPI

**Carril:** ligero. Se agrega un proveedor de IA que guarda la misma credencial
cifrada existente; `ai_credentials.provider` es `varchar(191)`, por lo que no
requiere cambiar el esquema ni publicar un contrato nuevo.

## Problema

El CRM no permite elegir Claude mediante la API Anthropic-compatible de MWAPI.
Su endpoint de mensajes y autenticación son distintos de Chat Completions.

## Criterios de aceptación

1. Ajustes → IA ofrece «Claude (MWAPI)», con URL fija
   `https://api.mwapi.dev/v1` y los ocho modelos indicados en el catálogo.
2. La llave se ingresa en un campo secreto, se prueba contra `/messages` y se
   guarda cifrada en el servidor. La muestra «Ejemplo» no se configura como
   credencial.
3. El agente y el juez del Laboratorio pueden usar el proveedor con el formato
   Anthropic Messages; el cerebro externo conserva su contrato OpenAI-compatible
   y el CRM traduce la solicitud y la respuesta.
4. Cambiar de proveedor no reutiliza una llave guardada para otra URL. El
   proveedor activo solo cambia al guardar la nueva configuración.

## Decisiones y límites

- Se usa `POST https://api.mwapi.dev/v1/messages` con `x-api-key`,
  `anthropic-version` y `max_tokens`; los bloques de texto se convierten al
  formato interno del CRM.
- Los modelos se ofrecen como sugerencias editables y no se consulta ni se
  supone que una cuenta tenga acceso a todos. «Probar conexión» determina si
  la llave y el modelo elegidos están habilitados.
- MWAPI recibe las solicitudes y la clave que se configure allí. No se lee el
  portapapeles ni se inserta la muestra «Ejemplo».
- No se agregan SDKs, tablas, migraciones ni envío en streaming.
- Referencias: [MWAPI](https://api.mwapi.dev/home),
  [Anthropic Messages API](https://docs.anthropic.com/en/api/messages).
