# Revisión comercial del 4 de noviembre de 2026

Se revisaron 685 mensajes de 84 chats individuales correspondientes al
3 de noviembre (00:00–23:59 de Colombia). Se excluyeron grupos, pruebas,
revendedores y contactos personales o con IA pausada a nivel de contacto.
No se usó el historial completo. La evidencia depurada permanece privada en
la VPS; no se incorpora a Git ni se enviaron mensajes de prueba a clientes.
Esta revisión no ejecutó el Laboratorio ni llamadas pagadas adicionales al modelo.

## Hallazgos y cambios

- El interruptor general del agente estaba apagado. Las tres sesiones estaban
  conectadas, pero WhatsApp 4 seguía excluido mediante la política manual.
  Por petición expresa del dueño se habilitan las tres líneas; se conservan
  pausas por conversación, soportes, contactos personales y revendedores.
- «Amazon y Netflix»: antes Amazon aislado no se reconocía como Prime y se
  podía cotizar solo Netflix. Se usa el alias y, para hasta tres plataformas,
  se agrupan las plantillas exactas en una sola respuesta con nombres. Si falta
  una plantilla o hay más de tres plataformas, se entrega al dueño. Sin sumar
  descuentos ni aprender los valores negociados que aparecen en el historial.
- «Okay perfecto», «Okey perfecto» y «Por fis» continúan con `/proceso` tras
  una oferta. Mencionar una plataforma nueva no acepta por error la anterior.
- «Me envías para enviar el dinero», «A dónde puedo pagar» y «El pago a este
  mismo número» usan `/pago` solo con oferta/proceso previo y cierran la atención
  automática para validación del dueño.
- «Mi pantalla se encuentra bloqueada», «Sigo teniendo problemas con la pantalla»,
  «Tengo un probemos con mi cuenta» y «La contraseña no es así» se priorizan como
  soporte. No hace falta repetir el nombre de la plataforma para pausar la IA.
- Compras previas, recuperación de información, renovaciones y solicitudes de
  reventa se entregan al dueño. Una compra explícitamente nueva sigue pudiendo
  cotizarse; no se confunde «Ya tengo una cuenta y quiero comprar otra» con soporte.
- Se evita repetir el saludo si ya está en el historial, incluso si la memoria
  del servicio externo todavía no registró que había saludado.
- El aprendizaje diario omite mensajes con campos de credenciales/licencias,
  archivos en base64 y tokens largos antes de consultar al proveedor.

## Precios y activación

Se mantienen sin modificar las respuestas rápidas aprobadas. Disney conserva
$12.000; Crunchyroll $9.000, Paramount $12.000 y HBO/Max $9.000 por 30 días.
Spotify/«spoty» se reconoce, pero falta una respuesta rápida aprobada: se deja
al dueño y no se copia la oferta de un chat para crearla automáticamente.

Las 531 conversaciones que inicialmente estaban pausadas o en atención humana
no se reactivan en bloque. Al cambiar la configuración se descartan despachos y
saludos anteriores, y los recordatorios ya vencidos de WhatsApp 4 pasan a revisión.
Los nuevos entrantes elegibles usan el agente; no se reproduce la bandeja histórica.
La recuperación del conector conserva sus límites de tres reintentos y parada
por estados de rechazo. Reactivar el agente por QR no garantiza ausencia de
nuevas restricciones de la cuenta.

Las reglas completas se mantienen en
[el registro canónico](ARBOL-DECISIONES-CONVERSACIONES.md).
