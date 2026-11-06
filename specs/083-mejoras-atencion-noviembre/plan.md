# Plan

1. Extender el clasificador determinista con casos afirmativos y negativos de
   pago, espera, exclusión y renovación; actualizar guardas de reglas aprendidas.
2. Revalidar una pregunta inicial contra los entrantes que ya están guardados.
   Rechazar solo la pregunta obsoleta con el 409 documentado, sin guardar un
   saliente ficticio ni pausar el chat; el nuevo entrante conserva su despacho.
   El cliente Nea ya trata los conflictos 409 como silencio sin reintento.
3. Unificar saludo horario en primer saliente comercial y Marketplace.
4. Añadir API interna paginada y panel de pendientes de solo lectura, con índices
   existentes, aislamiento por organización y ventana de 30 días.
5. Validar casos reales con datos sintéticos, tipos/lint/tests/build y UI local.
6. Publicar CRM y agente, preservar variables/pausas y comprobar versiones,
   contrato de cancelación, cola y aprendizaje sin mensajes reales ni LLM pagado.
