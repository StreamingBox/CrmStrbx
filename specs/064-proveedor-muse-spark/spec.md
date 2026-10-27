# 064 — Proveedor Meta Muse Spark

**Carril:** completo, porque el ID del proveedor también forma parte del tipo
de datos de `ai_credentials.provider`. La columna SQL existente es `varchar`,
así que se amplía el tipo de aplicación sin migración física.

## Problema

El CRM no presenta Meta Model API como proveedor dedicado, aunque Muse Spark
acepta Chat Completions compatibles con OpenAI. Hoy se podría configurar como
proveedor genérico, pero el usuario tendría que conocer y copiar manualmente la
URL y el nombre del modelo.

## Criterios de aceptación

1. «Meta Muse Spark» aparece como proveedor en Ajustes → IA.
2. El preset usa `https://api.meta.ai/v1` y su modelo sugerido es
   `muse-spark-1.3`; el CRM conserva el flujo existente de probar, guardar,
   cifrar y cargar modelos.
3. La guía de configuración enlaza la creación de la clave de Meta Model API y
   explica que el usuario debe guardar su propia clave antes de poder activarlo.
4. Agregar el preset no reemplaza ni modifica la configuración del proveedor que
   ya está activo.

## Decisiones y límites

- Se integra Muse Spark mediante Meta Model API y el endpoint compatible de
  Chat Completions; no se integra el asistente personal Muse ni capacidades
  multimodales no usadas por el adaptador actual.
- La clave se crea en Meta y se pega directamente en Ajustes → IA; no se guarda
  en el repositorio ni en el navegador.
- Referencias oficiales: [Meta Model API](https://dev.meta.ai/docs/overview),
  [autenticación y claves](https://dev.meta.ai/docs/authentication),
  [Chat Completions](https://dev.meta.ai/docs/api-reference).
- Al cambiar a un proveedor con otra base URL, la clave guardada del proveedor
  anterior no se reutiliza para probar, listar modelos ni guardar.
