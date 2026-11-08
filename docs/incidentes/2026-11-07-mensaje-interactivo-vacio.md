# Mensaje interactivo sin contenido visible

## Evidencia

El chat mostrado por el operador en WhatsApp 4 tenía 12 filas entrantes de tipo
`text`, todas sin texto, adjunto, cita ni error. La última coincidía con las
19:15:51 de Colombia del 7 de noviembre. La bandeja usaba el tipo como resumen
(`text`) mientras el hilo ocultaba las filas vacías.

La lectura del modelo original de esa misma sesión confirmó `type=interactive`,
`nativeFlowName=cta_url`, `body` vacío y `caption` de 98 caracteres. El aviso decía
«Tu IA aprendió cosas nuevas», seguido de una actualización de conocimientos
desde los chats de empresa. El contacto tenía perfil empresarial y nombre
verificado «How to teach your AI». La evidencia no corresponde a un cliente
enviando un mensaje vacío ni acredita una ejecución del aprendizaje del CRM.

## Causa y corrección en 1.10.80

La biblioteca solo pasaba `caption` a `body` si había un archivo. Nuestro
adaptador leía únicamente `body` y normalizaba ese interactivo como texto nulo.

- Se lee primero `body` y después `rawData.caption` válido, también en citas y
  salientes manuales.
- La ingesta rechaza texto realmente vacío antes de tocar BD o automatizaciones;
  preserva adjuntos y citas.
- Una revisión histórica puede rellenar filas vacías del mismo mensaje y
  organización sin duplicarlas, notificar, reeditar ni responder al pasado.
- El resumen y el hilo explican los registros heredados aún no recuperados.

Las pruebas ejercitan el caption observado, entrada vacía sin acceso a BD,
recuperación durante sincronización y actualización limitada a la organización.
La recuperación operativa relee los IDs originales; solo rellena texto que
WhatsApp todavía entrega. No se inventa contenido ni se envían mensajes de prueba.

En la reparación operativa, WhatsApp entregó contenido para 2 de los 12 IDs.
Se rellenaron esas dos filas —incluida la del aviso reportado—, conservando IDs,
fechas, línea, contador no leído y estado de atención. Los otros 10 registros
se conservaron: esta sesión no entregó su contenido. No se borraron mensajes.
