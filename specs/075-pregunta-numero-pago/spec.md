# Pregunta breve por el número de pago

Fecha: 2026-11-02. Carril ligero: no cambia datos ni contratos públicos.

## Problema

Tras recibir la oferta de Netflix y `/proceso`, el cliente pregunta «A qué
número ?». El agente no reconoce que solicita el destino del pago y el dueño
debe enviar los medios manualmente.

## Comportamiento y aceptación

- En chats individuales habilitados para automatización, después de una oferta
  aprobada o `/proceso`, «¿A qué número?» y «¿A cuál número?» solicitan `/pago`.
  Se aceptan «por favor» y verbos como «te envío», «pago» o «consigno».
- Secuencia verificable: saludo → Netflix / por favor → oferta guardada →
  «Sí por favor» → `/proceso` → «A qué número ?» → `/pago` y atención humana.
- El cuerpo sale de la respuesta rápida configurada, sin inventar números ni
  consultar el modelo. Si falta o resulta ambigua, guarda silencio y escala.
- Sin oferta/proceso previo, después de enviar el pago, ante soporte, pago
  completado o preguntas ajenas («¿a qué número llamo?», «¿qué número de
  cuenta tengo?»), no se envían datos de pago por esta regla.
- Conserva las exclusiones de grupos, revendedores, atención humana y líneas
  suspendidas o manuales. No reactiva conversaciones ni envía mensajes antiguos.

## Fuera de alcance

No se codifican datos bancarios, no se confirman pagos y no se envía nada al
cliente de la captura: el ejemplo se usa para pruebas con datos sintéticos.
