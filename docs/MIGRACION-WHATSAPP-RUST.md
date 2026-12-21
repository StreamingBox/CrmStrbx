# Migración de WhatsApp Web a WhatsApp-Rust

## Objetivo

Atender las líneas QR con el conector Rust, conservar su identidad dentro del CRM y retirar Chromium después de completar la recuperación histórica. La sesión Rust persistente vive en su propio volumen cifrado. El historial del CRM y los adjuntos disponibles conservan sus rutas actuales de almacenamiento.

## Producción

Las versiones CRM 1.11.19 y posteriores configuran las cuentas migradas con `connector=rust` y reconexión automática. Las sesiones Rust se ejecutan en contenedores separados. La antigua sesión de WhatsApp Web solo se puede iniciar en modo histórico cuando `WHATSAPP_RUST_PREPARE=on`. No debe recibir mensajes ni hacer envíos al cliente durante esta etapa.

La recuperación de chats guarda un checkpoint por cuenta bajo `/data/whatsapp-migration`. Cada chat se marca completo después de importar su historial. Si WhatsApp Web devuelve una página sin mensajes nuevos, incluso al repetir la última página en vez de devolverla vacía, la lectura llegó al límite disponible y se guarda el checkpoint. Los adjuntos históricos se recuperan en lotes con concurrencia acotada. El contador de no leídos es metadato auxiliar: si falla su actualización, no invalida el historial importado ni bloquea el checkpoint. Solo se considera terminada la lectura cuando `state=completed`, `errors=0` y `chatsProcessed=chatsFound` para cada cuenta.

Después de reconectar Chromium, WhatsApp Web puede exponer primero una lista
parcial de chats. Guarda el mayor `chatsFound` observado por cuenta como línea
base y vuelve a consultar después de que cargue la lista. No aceptes como total
un trabajo completo cuyo `chatsFound` sea menor que esa línea base; el
checkpoint de chats ya confirmados permite reanudar sin borrar mensajes.

Consulta de estado, desde el directorio protegido de operaciones:

```bash
python3 /opt/strbx/experiments/whatsapp-migracion-11112/operar-11119.py sync-status
python3 /opt/strbx/experiments/whatsapp-migracion-11112/estado-rust.py \
  strbx-whatsapp-migracion-whatsapp-2-1 \
  strbx-whatsapp-migracion-whatsapp-4-1
```

El endpoint temporal de recuperación requiere `WHATSAPP_RUST_PREPARE=on`, autorización Bearer y una cuenta Rust configurada. Solo admite adjuntos de esa cuenta. **La descarga histórica todavía se realiza mediante el cliente de WhatsApp Web** (`downloadWhatsappWebFile`), por lo que también necesita `WHATSAPP_WEB_ENABLED` activo y la sesión Web disponible. Rust no implementa actualmente esa recuperación histórica. Si Web está apagado, el entrypoint no instala Chromium y los adjuntos pendientes no se pueden recuperar por este endpoint. Al terminar los intentos de recuperación, o aceptar explícitamente los adjuntos no recuperables, apaga `WHATSAPP_RUST_PREPARE` y recrea la aplicación. No registres tokens, teléfonos, IDs de chat, contenido ni credenciales en este runbook.

## Retirada de Chromium y su caché

Haz esta limpieza después de verificar el checkpoint completo de ambas cuentas. Antes, conserva el respaldo cifrado de la base de datos. La copia Chromium de las sesiones es temporal y se elimina al final, una vez comprobado Rust. No borres historial de MariaDB, adjuntos del CRM ni el volumen cifrado de Rust.

1. Confirma que todas las cuentas activas tienen conector Rust y todos sus servicios están `ready`. Revisa el estado de adjuntos. Mientras se intenten recuperar adjuntos históricos, conserva WhatsApp Web habilitado y la sesión necesaria disponible. Si el operador acepta que los adjuntos pendientes no se recuperen, registra la cantidad antes de continuar.
2. Despliega CRM 1.11.24 o posterior. Comprueba salud CRM, estado de Rust y recepción por cada línea. No envíes mensajes de prueba a clientes reales.
3. Cuando el proceso de adjuntos ya no tenga elementos pendientes por intentar, apaga `WHATSAPP_RUST_PREPARE` y recrea la aplicación. Si se decide retirar Chromium antes de terminar los intentos, detén el worker y registra los pendientes y fallidos. El estado `failed` significa que el intento no obtuvo el archivo, y debe reportarse antes de retirar el respaldo de sesión.
4. Elimina únicamente los perfiles de navegador bajo `/srv/strbx/data/crm/app/whatsapp-web`. Conserva los checkpoints hasta cerrar la verificación y luego elimina solo los archivos de checkpoint de esta migración.
5. Después de confirmar recepción por Rust en ambas líneas, elimina también la copia cifrada temporal de las sesiones Chromium en `/opt/strbx/backups`. Conserva el respaldo de MariaDB y el volumen cifrado de Rust.
6. Verifica que no queden procesos Chromium en el contenedor CRM y que el directorio de perfiles haya desaparecido. Limpia el caché de compilación obsoleto de Docker con `docker builder prune -af`; elimina únicamente imágenes antiguas del CRM que no estén en uso. No uses `docker system prune` ni borres volúmenes.

Los mensajes y medios vinculados que el CRM ya importó se conservan en su base y almacenamiento del CRM. Eliminar el perfil Chromium borra la copia de caché y credenciales de WhatsApp Web, no los registros CRM ni la sesión SQLCipher de Rust.

## Límites conocidos del conector

El conector Rust conserva capacidades diferentes de WhatsApp Web. El envío de archivos está limitado a 16 MiB y el envío de stickers no está disponible. La API de acciones del Chromium anterior tampoco se debe dar por soportada por Rust sin una implementación y prueba explícitas. La limpieza debe ocurrir después de validar los flujos reales que necesita el negocio.

## Verificación productiva del corte

Verificado el 21 de diciembre de 2026. CRM `1.11.24` está sano y las dos sesiones Rust están en estado `ready`. El checkpoint terminó sin errores con 1.123 chats en WhatsApp 2 y 543 en WhatsApp 4. El contador de mensajes nuevos fue cero en la última pasada porque la importación es idempotente y el historial ya estaba registrado.

`WHATSAPP_WEB_ENABLED=off` y `WHATSAPP_RUST_PREPARE=off` quedaron aplicados. El perfil Web y los checkpoints temporales se eliminaron después de validar Rust. Se conservaron la base de datos, los medios ya guardados por el CRM, los volúmenes Rust y el respaldo cifrado de la base. Se retiraron imágenes antiguas del CRM y se limpió el caché de compilación de Docker; se mantuvieron las imágenes `1.11.23` y `1.11.24` para reversión.

La cola temporal de 4.402 adjuntos históricos se detuvo tras 3.960 intentos: 453 archivos quedaron recuperados, 3.507 intentos fallaron y 442 elementos no alcanzaron a procesarse. No se borraron sus registros ni los medios ya guardados. Los adjuntos fallidos o pendientes no se pueden recuperar con Rust mientras WhatsApp Web esté apagado, porque la ruta actual de recuperación todavía depende de Chromium.

## Registro de cambios

- CRM 1.11.17 añadió lectura histórica por páginas y checkpoint por chat.
- CRM 1.11.18 limitó la cola de descargas históricas y añadió recuperación protegida de adjuntos pendientes.
- CRM 1.11.19 permite un intento acotado en la recuperación masiva; los reintentos normales bajo demanda se mantienen.
- La recuperación de grupos puede tardar más que la de conversaciones individuales. Un perfil histórico no se elimina mientras queden chats pendientes.
- CRM 1.11.22 trata los contadores de no leídos como datos auxiliares durante la importación histórica; los errores de historial y de checkpoint siguen dejando el chat pendiente.
- CRM 1.11.23 registra la fase y un detalle técnico saneado tras agotar los reintentos; oculta JID, números, correos y enlaces.
- CRM 1.11.24 reconoce una página repetida sin IDs nuevos como fin de historial disponible y completa el checkpoint del chat.
- CRM 1.11.24 no instala Chromium cuando `WHATSAPP_WEB_ENABLED=off`, incluso con recuperación de adjuntos Rust activa.
