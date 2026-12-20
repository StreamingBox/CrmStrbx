# Almacenamiento de adjuntos

Los adjuntos se conservan mientras existan sus registros. No hay borrado automático del historial. Las imágenes y los videos se guardan por organización. Los archivos con ID `ma_` son inmutables.

## Duplicados

`scripts/deduplicar-medios.py` compara tamaño y SHA-256 dentro de cada organización. Solo procesa archivos regulares con más de 24 horas, permisos y propietario iguales, sin atributos extendidos. Conserva todas las rutas mediante enlaces físicos. No modifica filas de la base de datos. Requiere Linux con `renameat2`.

Primero ejecuta con `--root /ruta/media` para simular. Añade `--apply` para aplicar. Usa `flock` y prioridad baja para tareas periódicas. Los bytes informados son una estimación de bloques liberados.

En la VPS de Strbx, `/etc/cron.d/strbx-media-dedup` ejecuta la deduplicación diariamente a las 03:17 de Bogotá con prioridad baja. Los registros rotan semanalmente.

Antes de regresar a una versión anterior a 1.11.11, desactiva esa tarea, detén la app y ejecuta `--restore` para estimar el espacio. Añade `--apply` para separar los enlaces en archivos independientes. El script verifica contenido y espacio disponible. Las versiones anteriores podían sobrescribir archivos en su ruta y afectar otros enlaces.

## Almacenamiento externo

Configura un bucket privado compatible con S3 mediante `MEDIA_BUCKET_ENDPOINT`, `MEDIA_BUCKET_NAME`, `MEDIA_BUCKET_REGION`, `MEDIA_BUCKET_KEY_ID` y `MEDIA_BUCKET_SECRET` en el entorno seguro del servidor. Activa `MEDIA_STORE=bucket` cuando esté validado. El CRM conserva lectura desde disco para archivos existentes y usa disco si falla la escritura externa.

La imagen incluye `/app/migrate-media-bucket.mjs`. Ejecútalo por organización con `--organization=ID --limit=100`. Sin `--apply` solo inspecciona. Con `--apply` copia y verifica SHA-256 del objeto remoto. Usa `--after=ID` con el cursor `nextAfter` para continuar. `--delete-local` elimina únicamente copias verificadas con al menos siete días. Conserva una copia de seguridad independiente del bucket.

Los registros cuyo archivo no existe se omiten para investigarlos. Nunca se eliminan automáticamente por esa razón.
