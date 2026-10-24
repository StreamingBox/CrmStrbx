# 057 — Recuperación de historial y estado parcial

Carril ligero, escrito antes de implementar. No cambia tablas ni contratos
públicos; se amplía únicamente la respuesta de la API interna de sincronización.

## Problema comprobado

El chat señalado por el usuario contiene tres textos y avisos de sistema en la
sesión QR correcta. WhatsApp Web informa una transferencia incompleta, sin tipo
que permita solicitarla mediante syncHistory. Cargar anteriores no entrega más
mensajes; la dirección telefónica alternativa tampoco devuelve otro historial.
El CRM informa «Chat actualizado» aunque esa revisión no confirma integridad y
muestra avisos vacíos como si fueran mensajes.

## Aceptación

- Revisar hasta 500 mensajes por conversación sin cambiar la carga inicial de
  80 mensajes del navegador ni la revisión global de 20 por chat.
- Si WhatsApp acepta una petición de historial, esperar y releer la colección
  durante una ventana acotada, incorporar entregas tardías e IDs únicos y mostrar
  progreso. No interpretar el booleano de solicitud como historial completo.
- Distinguir revisión terminada de historial completo, parcial, pendiente,
  limitado o desconocido. Informar la limitación de WhatsApp sin prometer una
  recuperación total. No forzar estados, permisos o límites internos del proveedor.
- Omitir avisos de sistema al importar y ocultar burbujas vacías heredadas sin
  borrar filas ni ocultar multimedia, texto, fallos o mensajes citados.
- Mantener aislamiento por organización y línea, idempotencia y límite de dos
  trabajos. Un fallo o espera agotada no pierde los mensajes ya recuperados.
- Verificar transferencia tardía, negativa del proveedor, timeout, filtros y
  presentación móvil mediante pruebas automáticas y navegador con datos ficticios.

No se desvinculan sesiones, no se alteran bases privadas de WhatsApp y no se
inventan mensajes anteriores que solo estén disponibles en el teléfono.
