# Revisión comercial del 2 de noviembre de 2026

Se revisaron 2.083 mensajes de 176 chats individuales del 1 de noviembre y
del día 2 hasta las 19:21 de Colombia. Se excluyeron grupos, revendedores y
contactos personales. Los ejemplos se anonimizaron antes de su revisión;
las transcripciones privadas no se incluyen en Git. No se ejecutaron
evaluaciones pagadas ni llamadas adicionales al proveedor de IA.

## Cambios basados en la revisión

- Soporte: «tengo con uds Netflix y me acaba de salir este letrero» recibió una
  cotización. Se reconoce como soporte; también «Solo no ingresa» y «No pude
  ingresar a esta», aunque no repitan la plataforma.
- Entrada comercial: «Información» y «Para una pantalla por favor» deben recibir
  la pregunta aprobada por la plataforma, una sola vez.
- Continuidad: «Porfa» tras una oferta usa `/proceso`; «Siii dale» se interpreta
  como confirmación, sin saltar a pagos. Los saludos horarios no invalidan el
  reconocimiento de ofertas/proceso anteriores.
- Pago: «¿Tiene Daviplata?» y «¿Consigno a este número?» usan los medios guardados
  si existe oferta/proceso. «Me envías la cuánta porfa» requiere el proceso previo.
  Un pago ya realizado se deja para validación del dueño.
- Agradecimientos: no se responde ni se pausa automáticamente el flujo por un
  «Gracias» aislado. Preguntas de combos usan únicamente el atajo aprobado.
- Escalados: las decisiones automáticas llevan motivo `modelo`, en vez de afirmar
  que el cliente pidió una persona.

## Configuración confirmada

El propietario solicitó habilitar el agente en las líneas principal, WhatsApp 2
y WhatsApp 4. La exclusión manual de WhatsApp 4 se retira tras vencer su pausa
temporal. Se conservan chats ya tomados por personas, soportes, revendedores,
grupos y contactos con IA desactivada; no se reproducen mensajes antiguos.

El propietario confirmó conservar `/disney` a $12.000 pese a ejemplos de otra
variante en el historial. No se cambian precios ni medios de pago.

En la configuración revisada faltaban atajos de HBO/Max, Paramount y Crunchyroll.
Después de la revisión, el propietario confirmó sus precios: HBO/Max $9.000,
Paramount $12.000 y Crunchyroll $9.000. Se guardaron las respuestas únicas
`/max`, `/paramount` y `/crunchyroll` con esos precios, sin inventar condiciones.
Las propuestas pendientes de Aprendizaje no se activan en bloque: algunas
confunden disponibilidad con soporte o sugieren un atajo que no responde la pregunta.

Las reglas completas están en [el registro canónico](ARBOL-DECISIONES-CONVERSACIONES.md).
