# Rendimiento, stickers, seguridad y almacenamiento — 24 de octubre de 2026

## Cómo se midió

Consultas de solo lectura desde la VPS contra la base real del CRM, tres muestras
por operación, sin imprimir contactos, mensajes, contraseñas o direcciones de
conexión. Las cifras son del procesamiento/serialización del servidor, no del
tiempo total de una venta ni de una sincronización completa de WhatsApp. Los
tamaños son JSON sin compresión. Las filas cambian mientras el negocio atiende.

El viaje mínimo a la base externa fue de **118 ms**. El contenedor CRM, que
incluye Chromium y las sesiones QR, usaba unos 3,16 GiB de RAM en la muestra;
la API de ventas independiente usaba unos 148 MiB. Es una fotografía, no una
prueba de saturación de CPU ni una estimación del consumo exclusivo de Node.

## Qué estaba haciendo lenta la interfaz

1. Cada evento nuevo pedía toda la bandeja. Una ráfaga podía solapar respuestas
   completas y volver a consultar el hilo aunque solo cambiara un contador.
2. El hilo se cargaba entero: el mayor de la muestra tenía 617 mensajes.
3. El historial QR resolvía contactos y ejecutaba upserts antes de descubrir que
   un mensaje ya estaba guardado. Una revisión repetida pagaba esos viajes de
   red por cada duplicado.
4. Cientos de archivos históricos podían descargarse simultáneamente por
   Chromium. No existía una cola global que priorizara el archivo abierto.
5. Los mensajes enviados desde el teléfono esperaban siempre 2,5 segundos,
   incluso cuando no había un envío CRM pendiente que reconciliar.

## Cambios implementados en 1.10.0

- Una consulta de bandeja en vuelo y un refresco posterior si llegaron más
  eventos. Los eventos se agrupan y consultan IDs modificados; las consultas
  incrementales usan un cursor del servidor con solapamiento. Reconectar
  conserva una reconciliación completa para recoger eliminaciones perdidas.
- Carga inicial de los últimos 80 mensajes; se pueden pedir páginas anteriores
  conservando posición. Las respuestas de un chat anterior no contaminan el
  nuevo. Abrir una cita fuera de la página permite recuperar su original.
- Botón **Actualizar chat**: solicita historial a su línea QR y revisa hasta
  100 mensajes de esa conversación. El trabajo continúa en servidor, no se
  duplica al pulsar de nuevo y tiene un máximo de dos trabajos individuales
  simultáneos por organización.
- Identificación de mensajes existentes con una sola lectura por lote, antes
  de resolver contactos e intentar insertar. Los chats no leídos y recientes
  se revisan primero. Se conserva el dedup único en base para carreras reales.
- Tres descargas multimedia simultáneas como máximo, deduplicadas por
  organización y archivo. Una descarga solicitada por el operador tiene
  prioridad sobre historial en espera. Completar o fallar actualiza el mensaje
  por el evento existente `message.updated`.
- Recuperación de stickers pendientes al reconectar y reintento visible en
  burbujas fallidas. La sincronización ya no permite que un mensaje histórico
  haga retroceder la fecha de actividad de la conversación.
- El eco del teléfono espera únicamente los envíos realmente pendientes. La
  prueba de carrera verifica que el eco CRM no se importe como respuesta manual.

Comparación de algoritmos sobre el mismo conjunto de la segunda medición:

| Operación | Lista/hilo completo | Nueva operación | Resultado observado |
| --- | ---: | ---: | --- |
| Refresco cuando cambia un chat | 1.011 filas, 872.056 bytes | 1 fila, 1.829 bytes | 99,8 % menos JSON |
| Consulta de ese refresco, mediana | 353,8 ms | 237,7 ms | 32,8 % menos tiempo de consulta/serialización |
| Refresco sin cambios | Lista completa | 0 filas, 2 bytes, 122,8 ms | Evita retransmitir la bandeja |
| Apertura del hilo mayor | 617 mensajes, 578.550 bytes | 80 mensajes, 74.700 bytes | 87,1 % menos JSON inicial |
| Consulta del hilo, mediana | 182,8 ms | 127,2 ms | 30,4 % menos tiempo |
| Identificar 20 mensajes existentes | Resolución e inserción por mensaje | Una consulta, mediana 118,5 ms | Se evita trabajo repetido; no se midió un tiempo total de sincronización |

El coste mínimo de la conexión remota sigue existiendo. Migrar la base a una
red cercana a la app sería un proyecto de infraestructura con copia verificada,
prueba de consistencia y rollback; cambiar de lenguaje no elimina esa distancia.

## Stickers

Había 145 copias disponibles y nueve fallidas en la primera inspección. El botón
anterior solo abría el selector de archivos. La nueva biblioteca deduplica por
SHA-256 y encontró **115 stickers únicos**, leídos en unos 226 ms en la muestra.
Permite enviarlos por WhatsApp como sticker, importar un WebP y conservar el
borrador escrito. Las animaciones se mantienen; el límite distingue estáticos
de 100 KB y animados de 500 KB. Las burbujas conservan transparencia y no usan
la tarjeta de documento.

La biblioteca contiene stickers de conversaciones que se han sincronizado.
whatsapp-web.js 1.34.7 no publica un método para importar los paquetes o favoritos
privados guardados únicamente en el teléfono. No se presenta esa colección como
si fuera una importación de todos los favoritos del celular.

## Node.js y dependencias

Se comprobaron los ejecutables de producción: **CRM Node 22.23.4**, API de ventas
**Node 24.22.1**. Ambos corresponden a la publicación de seguridad del
[21 de octubre](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases),
que incluye correcciones DNS, TLS, Brotli y otras dependencias. La imagen CRM
ahora fija 22.23.4 para que una caché de Docker no oculte qué base se pretende usar.
No se encontró un runtime productivo anterior a esas versiones.

La auditoría de paquetes sí encontró 35 avisos, cinco críticos. Se actualizaron
Next 15.5.28, Sharp 0.35.5, Drizzle 0.45.2, Zod 4.6.7 y herramientas/transitivas
afectadas. Se adaptaron los records y el diagnóstico de entorno a Zod 4. El
[aviso crítico de Next/Sharp](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw)
describe el escenario glibc; la imagen CRM usa Alpine/musl. La versión instalada
figuraba afectada, pero eso no demuestra un incidente. Se aplica el parche y se
deshabilita el optimizador público, que estos adjuntos autenticados no utilizan.

Resultado posterior: **cero críticos, tres avisos altos residuales**. No se
ignoran ni se declara una auditoría completamente limpia:

| Residual | Exposición y tratamiento |
| --- | --- |
| [extract-zip: symlink traversal](https://github.com/advisories/GHSA-jmr9-qjv8-65gv) y [escritura por symlinks](https://github.com/advisories/GHSA-7pqw-9j4j-h8q3) | No hay parche oficial publicado. Se sustituye mediante parche pnpm su función de extracción por un rechazo explícito, probado antes de abrir archivos. El CRM utiliza Chromium del sistema y omite descargas automáticas. El auditor sigue detectando la versión nominal 2.0.1. |
| [Zod anterior a 4.6.6](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) en chromium-bidi de Puppeteer | El código HTTP/auth del CRM usa Zod 4.6.7. La copia 3.x restante pertenece al adaptador BiDi; esta app lanza su Chromium local con protocolo CDP explícito. No se identificó un camino de entrada público hacia ese parser. Sigue siendo deuda transitoria del proveedor; no se fuerza Zod 4 sobre un consumidor incompatible. |

En una instalación QR local se debe indicar Chromium del sistema; el instalador
ZIP de Puppeteer queda deshabilitado también fuera de Docker.

También se detectó una conexión a la base externa sin cifrar. Se incorpora
`ssl-mode=VERIFY_IDENTITY` con validación de CA y nombre del servidor, compartido
por runtime, migraciones y herramientas. La verificación de identidad se activa
expresamente en mysql2; no basta con comprobar la CA. La instalación local sin
TLS mantiene compatibilidad al omitir el parámetro.

## ¿Hace falta Go?

**Es viable añadirlo, pero no está demostrado que acelere el cuello actual.**
Las consultas remotas, las descargas y el navegador consumen el tiempo observado.
Node ya admite I/O asíncrona; separar cómputo pesado puede tener sentido cuando
su coste supera la comunicación entre procesos, como explica su
[guía de event loop y workers](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop).
El análisis de CPU y bloqueo debe preceder al cambio, también con Go y
[sus perfiles/pprof](https://go.dev/doc/diagnostics).

Un candidato concreto para una segunda fase sería un **gateway QR en Go con
[whatsmeow](https://github.com/tulir/whatsmeow)**, biblioteca multidevice que no
necesita ejecutar la página en Chromium. La posible reducción de memoria viene
de eliminar el navegador, no de una garantía de que todo backend Go sea más
rápido. Sería otro adaptador de WhatsApp: sesiones nuevas, matriz de compatibilidad
para LID/JID, grupos, respuestas, ediciones, reacciones, multimedia y reconexión,
pruebas con una línea de ensayo y canario antes de mover números comerciales.
La evaluación no instala ese transporte ni promete un consumo no medido.

Otro candidato es procesamiento intensivo de miniaturas/archivos, si un perfil
lo justifica. Cualquier servicio tendría red privada, autenticación propia,
alcance por organización, límites de tamaño/concurrencia y ninguna llave del
navegador. No aporta ventaja añadir un proxy Go que repita las mismas consultas.

## Historial en base: qué es copia útil y qué puede ser caché

WhatsApp explica que un dispositivo vinculado recibe y guarda localmente una
copia de historial reciente, no un archivo remoto completo de libre consulta:
[historial en dispositivos vinculados](https://faq.whatsapp.com/653480766448040/).
Su [política](https://www.whatsapp.com/legal/privacy-policy-eea/revisions/20260326)
indica que los mensajes entregados se eliminan de sus servidores. El teléfono,
sus copias de seguridad y cada dispositivo no son equivalentes a una API de
histórico garantizada. El método
[`syncHistory`](https://docs.wwebjs.dev/Client.html#syncHistory) solicita
sincronización, pero no garantiza recuperar cualquier mensaje antiguo.

Datos observados, sin eliminaciones:

| Contenido | Tamaño/cantidad |
| --- | ---: |
| Mensajes exactos | 20.318 |
| Texto de esos mensajes | 4.699.522 bytes, unos 4,7 MB |
| Tabla message, datos | 17.104.896 bytes |
| Índices de message | 15.187.968 bytes |
| Binarios multimedia registrados | 2.671.157.967 bytes, unos 2,67 GB |
| Mensajes anteriores a 7 / 30 / 90 días | 5.952 / 737 / 28 |

Es razonable limitar contenido, sobre todo multimedia. La eliminación total no
es necesaria para que el refresco sea incremental y tampoco elimina la copia
local que mantiene el propio navegador de WhatsApp.

Diseño propuesto para una fase de caché:

1. Conservar metadatos CRM, ID de mensaje externo, dirección, fecha, estado,
   relación de respuesta y claves de deduplicación. Mantener contactos, etiquetas,
   notas, etapas y ventas como datos propios del negocio.
2. Separar texto/binarios recuperables de esos metadatos y definir retención
   explícita (p. ej. 30 o 90 días), excepciones y comportamiento sin sesión QR.
3. Al abrir contenido expirado, intentar recuperación desde el dispositivo
   vinculado y mostrar indisponibilidad cuando WhatsApp no lo tenga. No mostrar
   un hilo vacío como si nunca hubiera existido.
4. Revisar contratos del bot, citas y búsqueda, y referencias compartidas a media
   antes de purgar. Preparar vista previa, archivo verificable y rollback de la
   transición. La purga es una decisión separada e irreversible de retención.

Esta versión conserva los datos existentes. El usuario puede revisar estas
cantidades y elegir una política conociendo la limitación de recuperación.

## Verificación y límites

- Tipos y lint pasan. Suite completa: 137 archivos, 1.296 pruebas correctas.
- Las pruebas cubren deduplicación/orden, concurrencia, prioridad, eco CRM,
  recuperación de fallos, autorización de stickers y sincronización individual.
- Compilación Next 15.5.28 correcta. Prueba en Edge con componentes reales,
  1.009 chats ficticios y API simulada: 80 mensajes iniciales, 160 al paginar,
  posición conservada, 100 eventos SSE agrupados en dos refrescos dirigidos,
  máximo una consulta de lista en vuelo, refresco individual, recuperación de
  descarga y de biblioteca, selector móvil de 390 px, borrador conservado y
  envío nativo por ID. No se usaron conversaciones reales para ese envío.
- Las comprobaciones de producción son salud, versión, rutas autenticadas y
  lecturas agregadas. No se hacen ventas de prueba ni envíos a clientes.
- El tiempo de entrega desde los servidores de WhatsApp depende del proveedor
  y de la sesión; reducir consultas locales no permite prometer latencia cero.
