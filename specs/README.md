# Especificaciones de Strbx CRM

Estas especificaciones conservan la historia de diseño del CRM y documentan
funciones implementadas, incluidas decisiones heredadas del proyecto base.
Las menciones a herramientas, plataformas, bases de datos y nombres de marca
anteriores son referencias históricas; no son dependencias ni instrucciones
vigentes para Strbx CRM.
No son instrucciones actuales de despliegue ni una lista exacta del estado de
producción: para eso consulta [README](../README.md), [AGENTS.md](../AGENTS.md)
y [la guía de VPS](../deploy/vps/README.md). **Esta carpeta no es el mapa
completo del producto.**

## Qué hay aquí

| | Carril | Artefactos |
|---|---|---|
| `001-vocero-core` | Ciclo completo | spec, plan, research, data-model, 5 contratos, tasks, checklist |
| `002-diseno-atlas-white-label` | — | spec + plan |
| `003-paridad-inbox-whatsapp` | — | spec |
| `014-canal-instagram` | Ciclo completo | spec |
| `015-motor-agenda-universal` | Ciclo completo | spec, plan, research, data-model, 2 contratos, quickstart, checklist, tasks + la enmienda constitucional que habilitó los conectores |
| `016-atribucion-capi` | Ciclo completo | spec, plan, research, data-model, 2 contratos, quickstart, checklist, tasks |
| `017-canal-messenger` | Ciclo completo | spec (sobre los cimientos de 014: mismo adaptador-por-canal y bandera) |
| `018-anuncio-de-origen` | Ciclo completo | spec, plan, data-model, tasks (puerto de la spec 212 de Vocero Cloud; enmienda la captura de 016) |
| `019-resultados` | Ligero | spec (puerto de la pantalla Resultados de Vocero Cloud, sin gasto publicitario ni migración) |
| `020-token-ia-ui` | Ligero, con el modelo de datos dentro | spec (puerto de `ai_credentials` de Vocero Cloud, #85: Ajustes → IA, migración aditiva `0015`, sin registro de llamadas) |
| `021-despacho-estandar` | Ciclo completo | spec, plan, data-model, 1 contrato, tasks (#89: el CRM le despacha cada turno al cerebro; puerto del despachador de Vocero Cloud, migración aditiva `0016`) |
| `022-canal-tiktok` | Ciclo completo | spec, plan, tasks (TikTok por Zernio sobre los cimientos de 014 y 017; migración aditiva `0018`; la ventana y los límites pasan a declararse por canal) |
| `023-ajustes-canales` | Ligero | spec (pantalla de Instagram, Ajustes → Estado, la cuenta de Zernio resuelta contra la llave, un secreto de firma para todos los canales y el webhook dado de alta por el CRM; puerto de cuatro arreglos de un CRM de cliente, sin migración) |
| `024-texto-social-ventana-humana` | Ligero | spec (el texto de la IA sale sin formato en redes; la ventana humana de 7 días de Instagram y Messenger pasa a ser una capacidad del canal con una sola puerta; puerto de dos specs de un CRM de cliente, sin migración) |
| `026-eliminar-conversacion` | Ciclo completo | spec, plan, tasks (eliminar una conversación o el contacto entero y pedirle al cerebro que la olvide; puerto de Vocero Cloud #106; sin migración, enmienda el contrato del 021 con el evento `conversation.deleted`) |
| `028-pulido-visual` | Ligero | spec (el compositor solo ofrece lo que el canal manda; bandeja vacía y filtro por canal; «multicanal» en menú, pestaña y entrada; un compositor por conversación) |
| `029-agente-no-calla` | Ligero | spec (el agente incluido contesta saludos y «hola, prueba»; solo calla ante un cierre; recordatorio de formato al final del turno; `pnpm eval:silencios` mide contra el modelo real) |
| `027-importar-contactos` | Ligero, con el modelo de datos dentro | spec (importar un CSV de contactos con vista previa y marcar contactos «sin agente»; puerto de Vocero Cloud #108, migración aditiva `0019`) |
| `030-secreto-zernio-cifrado` | Ciclo completo | spec, plan, tasks (el secreto de firma de Zernio de los tres canales sociales pasa a AES-256-GCM; migración aditiva `0020` y los secretos ya guardados se cifran al arrancar la app) |
| `025-despacho-recuerda` | Ciclo completo | spec, plan, tasks (el despacho anota qué mensajes debe; puerto de Vocero Cloud #111, #116 y #117, migración aditiva `0017`; enmienda el contrato del 021) |
| `038-contactos-secuenciales` | Ciclo completo | spec, plan, tasks (número estable por cliente, bandera por teléfono, tarjetas vCard guardadas y compartidas; ocultar la ventana Cloud API en el transporte QR; migración aditiva `0022`) |
| `039-whatsapp-multisesion` | Ciclo completo | spec, plan, tasks (varias sesiones QR persistentes, hilo por línea y respuestas/multimedia por la cuenta de origen; migración aditiva `0023`) |
| `040-banderas-contactos` | Ligero | spec (emoji de bandera según el país del teléfono en lugar del código `co`/`us`, oculto para identidades `@`) |
| `041-respuestas-rapidas` | Ciclo completo | spec, plan, data-model, contrato y tasks (respuestas de texto locales por organización, CRUD persistido en MariaDB y selector `/` en el compositor; independiente de las plantillas oficiales de Meta) |
| `042-etiquetas-conversaciones` | Ciclo completo | spec, plan, data-model, contrato y tasks (crear etiquetas de colores por organización, asignarlas por conversación y verlas en la bandeja) |
| `043-grupos-whatsapp-web` | Ciclo completo | spec, plan, data-model, contrato, tasks y guion E2E (sincronizar y responder grupos por la misma sesión QR, sin cliente/lead/IA automática, y separarlos de chats en la bandeja) |
| `044-exportar-contactos-google` | Ligero | spec (descarga CSV con encabezados reconocidos por Contactos de Google, por organización y sin grupos de WhatsApp) |
| `045-proveedor-gemini` | Ligero | spec (conectar Gemini API por su endpoint compatible con OpenAI y guardar la clave cifrada desde Ajustes → IA) |
| `046-sonido-chats-nuevos` | Ligero | spec (aviso sonoro de chats individuales entrantes, sin sonido para grupos) |
| `047-sincronizacion-google-contacts` | Ciclo completo | spec, plan, research, data-model, contrato API, quickstart y tasks (OAuth People API; upsert deduplicado y sincronización CRM→Google con secretos cifrados) |
| `048-fotos-perfil-whatsapp-web` | Ciclo completo | Fotos privadas de chats individuales WhatsApp Web en bandeja y ficha; descarga acotada y cacheada con fallback a iniciales |
| `049-ventas-streaming-box` | Ciclo completo | Ventas desde el CRM con consulta de inventario y entrega al chat |
| `050-apk-android` | Ligero | App Android instalada que abre el CRM web bajo HTTPS desde un WebView limitado al dominio oficial |
| `051-reacciones-movil-descarga-apk` | Ligero | Acceso de reacciones solo al seleccionar un mensaje en móvil y descarga del APK Android desde el menú del CRM |
| `052-ventas-multiples-enlaces` | Ciclo completo | Pedido atómico de varios productos/plataformas de Streaming Box desde Ventas o un chat, con entrega agrupada y enlaces HTTP(S) tocables en mensajes |
| `053-responder-editar-whatsapp-web` | Ciclo completo | Citar mensajes y editar textos propios de WhatsApp Web, con sincronización del CRM por SSE |
| `054-borradores-por-conversacion` | Ligero | Conserva el texto sin enviar de cada chat al cambiar de conversación, solo en memoria de la Bandeja |
| `058-ventas-recordatorios-notificaciones` | Ciclo completo | Mueve ventas confirmadas a Cliente, programa avisos de vencimiento por WhatsApp y prepara notificaciones Android push cifradas y opcionales |
| `059-piloto-atencion-comercial` | Ciclo completo, contrato aditivo | Perfil comercial seguro y allowlist por teléfono para probar automatización solo en un contacto WhatsApp |
| `063-resultados-ventas-streaming-box` | Ciclo completo | Guarda los totales confirmados por pedido sin credenciales y compara ventas reales con prospectos únicos nuevos desde el 24/10/2026 |
| `065-proveedor-claude-mwapi` | Ligero | Configura Claude por MWAPI con API Messages, clave cifrada y traducción compatible con el contrato OpenAI del cerebro |
| `090-codigo-netflix-una-vez-por-pedido` | Ciclo completo | Un intento automático de código por pedido en 30 días, compartido entre chats y suscripciones; las solicitudes manuales siguen permitidas |
| `092-mejoras-agente-comercial` | Ligero | Respuestas informativas basadas en conocimiento aprobado, aclaración neutral de ambigüedad y notificación en vivo con motivo seguro al escalar |
| `095-idempotencia-ventas-streaming-box` | Ciclo completo | Venta y renovación reanudables entre API externa, entrega WhatsApp y seguimiento CRM |
| `098-sincronizar-lectura-whatsapp` | Ligero | Marcar leído en la Bandeja sincroniza los recibos con la sesión WhatsApp de origen y deja pendiente el CRM si WhatsApp no confirma |
| `099-auth-esquema-invitaciones` | Ciclo completo | Declara `invitation.createdAt` para Better Auth 1.7.32 y agrega la columna con migración aditiva, conservando usuarios y sesiones |
| `100-fotos-perfil-whatsapp-rust` | Ligero | Recuperación bajo demanda de fotos ausentes en chats Rust; caché privada CRM y fallback a iniciales, sin migración |
| `101-publicar-estados-whatsapp-rust` | Ligero | Publicación manual de estados de texto, foto y video desde líneas QR Rust, con privacidad sincronizada desde WhatsApp |

Los tres carriles —ciclo completo, ligero y exento— están definidos en el
[Principio VI de la constitución](../.specify/memory/constitution.md). El
criterio no es el tamaño de la feature: es si toca el **modelo de datos** o un
**contrato publicado**.

Lo que se ve arriba es esa gradación en la práctica, antes de que estuviera
escrita: `001` era el producto entero y llevó el ciclo completo; los siguientes
fueron acotándose.

## Dónde está el resto

Entre `003` y la versión 1.2.0 de la app entraron doce features con
comportamiento observable —la API de servicio para un cerebro externo, bitácora
de etapas, alta manual de prospectos, monto, prioridad, ficha del lead, tema
oscuro, responsividad, plantillas multivariable, envío instantáneo, icono de la
pestaña y versión visible— **sin spec en esta carpeta**. Se implementaron antes
de que el Principio VI tuviera un carril intermedio, y esa es la razón, no una
excusa.

Su comportamiento sí está especificado, en dos sitios mejores que un documento
escrito a posteriori:

- **[`tests/e2e/`](../tests/e2e/)** — el comportamiento observable, con sus
  criterios de aceptación. A diferencia de un spec, estos guiones **se
  ejecutan**: cada uno tiene su `scripts/e2e-*.mjs` o se conduce con Playwright.
  Si el código deja de cumplirlos, se pone rojo.
- **El historial de PRs** — el problema que resolvía cada feature, las
  decisiones de diseño con su motivo, y qué se descartó y por qué.

No se van a escribir specs retroactivos para esas trece. Serían una cuarta copia
de algo ya documentado, y la única que nadie ejecuta: la que envejece hasta
contradecir a las otras tres, con el agravante de estar en la carpeta donde uno
espera encontrar la verdad.

## De aquí en adelante

Toda feature declara su carril **antes** de escribir código y deja su `spec.md`
aquí, ciclo completo o ligero. Un spec escrito después de implementar se marca
como tal en su encabezado: es documentación, no diseño, y confundirlos hace
creer dentro de un año que esas decisiones se tomaron antes de programar.
