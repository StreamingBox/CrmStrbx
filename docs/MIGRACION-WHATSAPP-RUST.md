# Migración de WhatsApp Web a WhatsApp-Rust

## Objetivo

Atender las líneas QR con el conector Rust, conservar su identidad dentro del CRM y retirar Chromium después de completar la recuperación histórica. La sesión Rust persistente vive en su propio volumen cifrado. El historial del CRM y los adjuntos disponibles conservan sus rutas actuales de almacenamiento.

## Producción

### Estado vigente — línea sin Chromium en operación normal (CRM 1.11.37)

La línea **+57 324 776 0836** ya no es un piloto. Usa el flujo normal del CRM
para mensajes, automatizaciones y funciones compatibles del conector Rust. El
servicio se inicia automáticamente con Compose (`WHATSAPP_RUST_AUTOSTART=on`)
y conserva su sesión cifrada persistente en `/srv/strbx/data/crm/whatsapp-rust`.
Al desplegar una versión que cambie el conector, reconstruye y recrea `app` y
`whatsapp-rust` con el perfil `whatsapp-rust`; conserva el directorio `/datos`
y `/srv/strbx/sites/crm/whatsapp-rust/sesion.key`. No hace falta volver a
vincular mientras el estado de la sesión siga `ready`.

Los apartados siguientes sobre piloto y límites de la prueba inicial son
históricos; no describen el funcionamiento actual de la línea.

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

El endpoint temporal de recuperación requiere `WHATSAPP_RUST_PREPARE=on`, autorización Bearer y una cuenta Rust configurada. Solo admite adjuntos de esa cuenta. Se puede mantener la recuperación de adjuntos Rust encendida con `WHATSAPP_WEB_ENABLED=off`; con WhatsApp Web apagado, el entrypoint tampoco instala Chromium. Al terminar la recuperación de adjuntos, apaga `WHATSAPP_RUST_PREPARE` y recrea la aplicación. No registres tokens, teléfonos, IDs de chat, contenido ni credenciales en este runbook.

## Retirada de Chromium y su caché

Haz esta limpieza después de verificar el checkpoint completo de ambas cuentas. Antes, conserva el respaldo cifrado de la base de datos. La copia Chromium de las sesiones es temporal y se elimina al final, una vez comprobado Rust. No borres historial de MariaDB, adjuntos del CRM ni el volumen cifrado de Rust.

1. Confirma que todas las cuentas activas tienen conector Rust y todos sus servicios están `ready`. Establece `WHATSAPP_WEB_ENABLED=off`. Si quedan adjuntos pendientes, conserva `WHATSAPP_RUST_PREPARE=on` para recuperarlos por Rust, sin iniciar WhatsApp Web ni instalar Chromium.
2. Despliega CRM 1.11.24 o posterior. Comprueba salud CRM, estado de Rust y recepción por cada línea. No envíes mensajes de prueba a clientes reales.
3. Cuando el proceso de adjuntos ya no tenga elementos pendientes por intentar, apaga `WHATSAPP_RUST_PREPARE` y recrea la aplicación. El estado `failed` significa que el intento no obtuvo el archivo, y debe reportarse antes de retirar el respaldo de sesión.
4. Elimina únicamente los perfiles de navegador bajo `/srv/strbx/data/crm/app/whatsapp-web`. Conserva los checkpoints hasta cerrar la verificación y luego elimina solo los archivos de checkpoint de esta migración.
5. Después de confirmar recepción por Rust en ambas líneas, elimina también la copia cifrada temporal de las sesiones Chromium en `/opt/strbx/backups`. Conserva el respaldo de MariaDB y el volumen cifrado de Rust.
6. Verifica que no queden procesos Chromium en el contenedor CRM y que el directorio de perfiles haya desaparecido. Limpia el caché de compilación obsoleto de Docker con `docker builder prune -af`; elimina únicamente imágenes antiguas del CRM que no estén en uso. No uses `docker system prune` ni borres volúmenes.

Los mensajes y medios vinculados que el CRM ya importó se conservan en su base y almacenamiento del CRM. Eliminar el perfil Chromium borra la copia de caché y credenciales de WhatsApp Web, no los registros CRM ni la sesión SQLCipher de Rust.

## Límites conocidos del conector

El conector Rust admite recibir y enviar stickers WebP individuales. Los estáticos tienen un límite de 100 KiB y los animados de 500 KiB; los demás adjuntos salientes están limitados a 16 MiB. La API de acciones del Chromium anterior tampoco se debe dar por soportada por Rust sin una implementación y prueba explícitas. La limpieza debe ocurrir después de validar los flujos reales que necesita el negocio.

## Registro de cambios

- CRM 1.11.25 habilita el envío de stickers WebP (estáticos y animados) por Rust, con límites validados en CRM y conector, y registra el acuse confirmado como enviado.

- CRM 1.11.17 añadió lectura histórica por páginas y checkpoint por chat.
- CRM 1.11.18 limitó la cola de descargas históricas y añadió recuperación protegida de adjuntos pendientes.
- CRM 1.11.19 permite un intento acotado en la recuperación masiva; los reintentos normales bajo demanda se mantienen.
- La recuperación de grupos puede tardar más que la de conversaciones individuales. Un perfil histórico no se elimina mientras queden chats pendientes.
- CRM 1.11.22 trata los contadores de no leídos como datos auxiliares durante la importación histórica; los errores de historial y de checkpoint siguen dejando el chat pendiente.
- CRM 1.11.23 registra la fase y un detalle técnico saneado tras agotar los reintentos; oculta JID, números, correos y enlaces.
- CRM 1.11.24 reconoce una página repetida sin IDs nuevos como fin de historial disponible y completa el checkpoint del chat.
- CRM 1.11.24 no instala Chromium cuando `WHATSAPP_WEB_ENABLED=off`, incluso con recuperación de adjuntos Rust activa.
