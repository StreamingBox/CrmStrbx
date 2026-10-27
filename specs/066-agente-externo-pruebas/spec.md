# 066 — Agente externo listo para pruebas

Estado: especificado antes de implementar (2026-10-27). Carril completo: amplía
el subconjunto de Chat Completions admitido por el proxy publicado.

## Problema

La llave Claude/MWAPI está conectada, pero la VPS no tiene un servicio que
reciba los despachos. Agente y Laboratorio permanecen deshabilitados. El dueño
pidió arreglarlo y dejar instrucciones para probar. Se instalará Nea 2.0.2,
el agente externo compatible con el contrato existente, en la misma VPS.

## Comportamiento y aceptación

- El despliegue opcional conecta Nea con el CRM por una red Docker interna,
  sin publicar puertos del agente ni de su almacenamiento PostgreSQL propio.
  La MariaDB y los datos del CRM conservan su función.
- La llave del modelo permanece cifrada en el CRM. Nea usa `/api/bot/llm` con
  una llave de servicio aleatoria, guardada solo en el entorno del servidor.
- El proxy Claude conserva texto y traduce herramientas de función, llamadas
  del asistente y resultados de herramientas entre OpenAI y Anthropic. Una
  respuesta que solo llama herramientas es válida. Los formatos no admitidos
  se rechazan explícitamente, sin perder silenciosamente contenido.
- El Laboratorio puede completar una conversación y un escalado con Claude,
  sin enviar mensajes a WhatsApp. Sigue funcionando con el interruptor global
  apagado, como establece el contrato del sandbox.
- El juez admite `sugerencia: null` como campo opcional ausente, manteniendo
  la validación de sugerencias completas. No penaliza reconocer un límite del
  conocimiento y escalar correctamente.
- La atención real queda restringida al teléfono de prueba suministrado por
  el dueño. El instalador no enciende el interruptor ni sobrescribe el perfil.
- La instalación es repetible y no imprime claves. Su documentación explica
  cómo cargar el perfil comercial, correr el Laboratorio y encender el piloto.

## Límites

Ampliación solicitada durante la implementación: cargar la guía comercial del
dueño `FLUJO-DE-ATENCION-COMERCIAL.md` como conocimiento aprobado y consultarla
ante novedades. El importador conserva una copia privada y respaldo en la VPS,
actualiza una misma entrada sin duplicarla, usa el rol comercial y conserva
nombre, saludo, tono e interruptor. Las instrucciones propias se conservan;
solo el preset genérico se reemplaza. Se adaptan Telegram/Facebook al handoff
del CRM y se excluyen precios de ejemplo y recargos entre líneas de WhatsApp.
El Laboratorio comercial prueba plataformas, planes, pago, excepción y humano.
Los cambios posteriores del archivo del PC requieren repetir su importación;
no hay acceso continuo desde la VPS al disco local del dueño.

No se desarrolla un agente nuevo ni se restituye el agente dentro del proceso.
No se amplía la atención a otros números. La integración Claude habilita texto,
imágenes y herramientas; audio exige un modelo de transcripción compatible y
no se presenta como soportado por Claude. Nea conserva memoria y cola durable
en una base propia de PostgreSQL, sin consultar directamente la MariaDB del CRM.

## Supuestos

Se usa la versión publicada Nea 2.0.2 fijada por digest. La prueba inicial será
comercial y el administrador conserva el control del interruptor. Su conocimiento
guardado determina qué puede responder; el agente escala lo que no conoce.

La prueba comercial detectó que el chasis upstream siempre exigía saludo y
calificación inicial, aun con `role=asistente_comercial`. Se añade una capa
local probada que cambia exclusivamente ese guion para el rol comercial,
conservando literalmente las reglas posteriores de handoff y los NUNCA. Los
otros roles conservan su chasis original. La imagen informa su variante y
commit de construcción para distinguirla de la imagen upstream.
