# Verificación del despliegue — 6 de noviembre de 2026

- CRM `1.10.75`, commit verificado `edb52f3`.
- Agente `2.0.2-strbx-commercial.7`, mismo commit de construcción.
- Tipos y lint correctos. Suite completa: 167 archivos y 1.576 pruebas correctas.
- Clasificador Python: 32 pruebas correctas, también ejecutadas al construir.
- Imágenes Docker de ambos servicios construidas sin errores; Compose válido.
- UI local: paginación de 20, selección, Escape/foco, error/reintento, estado
  vacío y timeout; escritorio y móvil de 360 px sin desbordamiento.
- UI real publicada: paginación siguiente/anterior, 20 filas por página,
  escritorio/móvil, cierre y ausencia de errores JavaScript. No se abrieron chats
  ni se enviaron mensajes durante la prueba.
- Consulta con base real antes de desplegar: 542 ms, 370 pendientes al corte;
  el total cambia cuando se atienden o llegan mensajes. La cola es de solo lectura.
- OpenAPI publicado contiene `reply_superseded`; pruebas del handler confirman
  que no envía ni devuelve messageId para una pregunta obsoleta y permite la
  oferta posterior con saludo horario.
- Se rechazaron dos propuestas pendientes inseguras del 5 de noviembre usando
  el propietario de la organización como revisor. No se aprobaron propuestas.
- Ambas aplicaciones saludables. WhatsApp principal y WhatsApp 2 listos;
  WhatsApp 4 listo, `manualOnly=true`, `autoConnect=false`. Se restauró una vez
  su sesión que ya estaba activa antes del reinicio, sin habilitar automatismos.
- Se conservaron disponibilidad global y pausas de conversaciones. No hay
  migraciones, llamadas pagadas de prueba ni cambios de precios.

El aviso `No LID for user` reportado durante el despliegue identifica un problema
del conector para resolver el destinatario. La captura estaba recortada y no se
localizó un error persistido en las últimas dos horas para atribuir su causa a
un chat concreto. Esta versión no se presenta como solución comprobada de ese
fallo independiente. Referencia:
https://github.com/wwebjs/whatsapp-web.js/issues/3834.

Las credenciales temporales y ayudantes de diagnóstico se eliminan al terminar;
se conservan las imágenes de rollback y las pruebas con datos sintéticos.
