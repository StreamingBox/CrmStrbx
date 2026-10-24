# Plan — Contactos personales fuera de Google

1. Agregar a `contact` el indicador persistente `exclude_from_google_sync` con
   migración MySQL aditiva.
2. Exponer la marca en el DTO y permitir cambiarla solo a owner/admin.
3. Hacer que el worker, backfill y CSV omitan los contactos marcados incluso
   después de reconectar Google.
4. Liberar/compactar números al excluir; al volver a incluir, encolar de nuevo
   y asignar consecutivo solo tras confirmar Google.
5. Si ya existe un mapeo Google, restaurar el nombre original y retirar los
   campos administrados por CRM sin borrar la persona ni otros datos.
6. Verificar tipos, lint y build; no se afirma prueba real contra Google sin
   credenciales de OAuth.
