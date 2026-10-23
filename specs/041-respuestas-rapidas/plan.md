# Plan — 041 Respuestas rápidas

1. Añadir tabla `quick_reply` e ID `qr_`; generar migración aditiva MySQL.
2. Implementar normalización/validación y CRUD autenticado, con consultas
   acotadas por organización.
3. Poner gestión de respuestas rápidas como vista principal de Ajustes →
   Respuestas rápidas; preservar las plantillas oficiales de Meta en otra
   pestaña.
4. Añadir búsqueda `/` en el compositor y sustituir el comando por texto sin
   enviar automáticamente.
5. Probar normalización, CRUD y navegación/inserción del comando; correr
   typecheck, lint y suite.
