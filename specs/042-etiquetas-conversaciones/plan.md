# Plan — 042 Etiquetas de conversaciones

**Carril:** ciclo completo (modelo de datos y DTO interno de la bandeja).

1. Añadir `conversation_tag` y `conversation_tag_assignment`, ambas con
   `organization_id`, índices y restricciones únicas; usar una clave de nombre
   normalizada para evitar duplicados con diferencias de mayúsculas/espacios;
   generar migración MySQL aditiva.
2. Crear API autenticada para listar/crear etiquetas y reemplazar la asignación
   de un chat. Validar la propiedad organizacional de cada ID en servidor.
3. Extender `ConversationDto` y las consultas de bandeja para devolver las
   etiquetas asignadas sin multiplicar filas de conversaciones.
4. Añadir creación y selector de etiquetas en Detalles; mostrar los distintivos
   en cada fila de la bandeja y refrescar al guardar.
5. Probar normalización, paleta, aislamiento de consultas/IDs y asignaciones;
   ejecutar typecheck, lint, tests, build y self-test de la UI cuando el entorno
   local esté disponible.

## Revisión constitucional

- I y III: toda consulta y mutación se limita por organización y cada tabla
  nueva tiene `organization_id` obligatorio.
- II y VIII: etiquetas internas, sin servicio externo ni llamadas a WhatsApp;
  mejoran la organización de conversaciones del CRM.
- IV: asignar de nuevo la misma etiqueta deja una sola relación por restricción
  única; reemplazar la colección es idempotente.
- V y IX: se requieren gates técnicos y ejercicio de la UI local.
- VI: spec y plan quedan escritos antes de cambiar código de aplicación.
