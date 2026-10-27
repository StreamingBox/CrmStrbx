# Plan

1. Instalar el par opcional Nea/PostgreSQL con imágenes fijadas por digest y
   volúmenes persistentes; reutilizar la red interna del CRM.
2. Generar/integrar BOT_API_KEY y contraseña PostgreSQL en `.env` con permisos
   0600; preservar valores previos y crear respaldo antes del cambio.
3. Extender el adaptador Claude al ciclo de herramientas de Nea. Validar entradas
   y resultados, incluidos asistentes sin texto, varias llamadas y bloques de
   imagen. No reenviar opciones desconocidas como si estuvieran soportadas.
4. Cubrir el ciclo completo con pruebas del adaptador y un E2E contra el agente
   usando el sandbox del CRM; verificar rechazos de firma y deduplicación.
5. Publicar Git, desplegar el CRM/servicio y verificar salud, versión, llamada
   real del modelo y conversación/escalado del Laboratorio. Documentar el piloto.

No hay migraciones del CRM ni cambio en los cuerpos del despacho. El proxy
amplía formatos admitidos sin cambiar los formatos de sus clientes existentes.
