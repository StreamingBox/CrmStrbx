# 045 — Proveedor Google Gemini

**Carril:** ligero. Agrega un preset del proveedor en Ajustes → IA; no cambia
la tabla de credenciales ni contratos publicados.

## Problema

El CRM solo presenta OpenRouter y una URL compatible configurable. Gemini API
ofrece compatibilidad con la API de OpenAI, pero su endpoint `v1beta/openai`
no termina en `/v1`; el normalizador actual agregaría una ruta incorrecta.

## Criterios de aceptación

1. Gemini aparece como proveedor dedicado en Ajustes → IA.
2. El preset llama a `https://generativelanguage.googleapis.com/v1beta/openai`
   sin añadir `/v1` y usa el mismo endpoint para chat y lista de modelos.
3. El modelo sugerido es `gemini-3.8-flash`; se puede reemplazar o seleccionar
   desde los modelos que publica la API.
4. La clave se ingresa y cifra con el flujo ya existente, no se expone después
   de guardarla, y se puede probar antes de guardar.

## Decisiones y límites

- Se usa la compatibilidad OpenAI de Gemini para no duplicar el adaptador del
  CRM. Algunas capacidades específicas de Gemini quedan fuera de esta ruta.
- La clave se crea en Google AI Studio y se pega directamente en Ajustes → IA;
  no se guarda en el repositorio ni en variables del navegador.
- Referencias oficiales: [compatibilidad con OpenAI](https://ai.google.dev/gemini-api/docs/openai/)
  y [modelos Gemini](https://ai.google.dev/gemini-api/docs/models).
