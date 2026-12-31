# Cambios de Strbx CRM

## 1.11.39 — Confirmación flexible y estado visible de códigos Netflix

- Después de la guía completa vigente del CRM, reconoce «CÓDIGO» y confirmaciones breves como «sí», «ok», «dale», «listo» o «ya lo solicité»; otras respuestas positivas fuera de esa guía no activan consultas.
- La Bandeja muestra si Irene está consultando, si el código ya se envió o si la entrega falló y requiere revisión. Si la consulta sigue abierta por más de dos minutos, avisa que el envío no está confirmado. El estado nunca incluye el código.

## 1.11.38 — Publicación de estados desde la línea sin Chromium

- Acepta el identificador histórico de la línea +57 324 776 0836 al publicar estados con varias líneas seleccionadas.
- Muestra esa línea como «WhatsApp sin Chromium», sin el rótulo histórico «Piloto».

## 1.11.37 — Línea sin Chromium en operación normal

- La línea +57 324 776 0836 conserva sus chats y ventas y usa el flujo normal del CRM, sin las restricciones de texto individual de la prueba inicial.
- Recibe grupos y archivos compatibles; habilita respuestas citadas, mensajes estructurados, reacciones y las automatizaciones configuradas para cada conversación.
- El servicio Rust inicia la sesión persistente automáticamente al levantar el contenedor, evitando que la línea quede desconectada después de un reinicio.
- Configuración deja de presentar la línea como piloto y describe sus capacidades actuales.

## 1.11.36 — Publicar estados desde varias líneas

- Permite seleccionar y publicar el mismo estado desde todas las líneas WhatsApp conectadas, incluidas sesiones WhatsApp Web y sin Chromium.
- Preselecciona las líneas conectadas, actualiza su estado periódicamente y muestra el resultado de cada publicación por separado.
- Conserva en cada línea la privacidad de estados configurada en WhatsApp; si el lote queda parcial, selecciona solo las líneas que no confirmaron.

## 1.11.35 — Publicar estados desde WhatsApp

- Agrega en Ajustes → WhatsApp un compositor para publicar estados de texto, foto y video desde líneas conectadas con WhatsApp-Rust.
- Usa conversaciones individuales existentes en la línea y respeta la privacidad de estados sincronizada desde el teléfono; si la privacidad no está disponible o no es compatible, detiene la publicación.
- Procesa fotos en el navegador y limita los archivos a 16 MB; acepta videos de hasta 90 segundos.

## 1.11.34 — Fotos de perfil en líneas sin Chromium

- Recupera desde la sesión WhatsApp-Rust las fotos de perfil que faltan o cuyo archivo local ya no está disponible.
- Conserva las fotos en el almacenamiento privado del CRM y muestra iniciales si WhatsApp no permite consultar una foto.
- La recuperación ocurre al mostrarse el contacto y no escanea ni descarga fotos de todos los chats al conectar.

## 1.11.33 — Compatibilidad del esquema de autenticación

- Agrega `invitation.createdAt`, requerido por la validación del adaptador Drizzle de Better Auth 1.7.32.
- La migración es aditiva y asigna una fecha predeterminada a invitaciones existentes; no modifica usuarios ni sesiones.

## 1.11.32 — Actualización de seguridad

- Actualiza Next.js, React, Better Auth, MySQL y el resto de dependencias directas compatibles; corrige dependencias transitivas vulnerables con overrides compatibles.
- Actualiza el runtime Node a 22.24.0 y Caddy a 2.11.9.
- Añade encabezados HTTP contra MIME sniffing, framing externo, filtración de referrer y objetos embebidos; fuerza HTTPS en visitas posteriores.
- Fija las GitHub Actions por SHA, limita el permiso de publicación GHCR al job que publica tags y agrega auditorías de npm y Rust al CI.
- Actualiza serde_json y dependencias del conector Rust; agrega actualizaciones semanales de Dependabot.
- Aplica siete días de enfriamiento a las actualizaciones de versión de Dependabot; las alertas de seguridad no se retrasan.
- Mantiene bloqueada por parche local la extracción ZIP vulnerable de Puppeteer; npm sigue reportando dos avisos de `extract-zip` aunque esa operación se rechaza antes de escribir archivos.

## 1.11.31 — Enrutamiento de lectura en líneas migradas

- Corrige la validación de WhatsApp-Rust al marcar conversaciones: compara el teléfono configurado de la línea, no el teléfono del cliente.
- Las lecturas de WhatsApp 2 y 4 ya no caen al runtime Chromium retirado; los chats pendientes pueden reintentarse desde la Bandeja.

## 1.11.30 — Sincronización de lectura con WhatsApp

- Al abrir un chat o marcarlo como leído en la Bandeja, el CRM también envía los recibos de lectura a la sesión WhatsApp correspondiente, incluidas WhatsApp 2 y 4 sin Chromium.
- Si WhatsApp no confirma la lectura, el CRM conserva la conversación como pendiente para permitir reintentar.
- El servicio Rust valida que las referencias de mensajes pertenezcan al chat solicitado antes de sincronizar la lectura.

## 1.11.29 — Diagnóstico seguro de mensajes Rust rechazados

- Cuando el CRM rechaza una entrega por validación, el conector informa solo las rutas de campos inválidos; nunca registra el contenido del mensaje, teléfonos ni identificadores.
- Conserva el rechazo como error de durabilidad para que WhatsApp-Rust no descarte el mensaje mientras se corrige la validación.
- Actualiza la etiqueta de los conectores migrados para desplegar WhatsApp 2 y 4 de forma conjunta.

## 1.11.28 — Reacciones en líneas sin Chromium

- El envío de reacciones de WhatsApp 2 y 4 usa el servicio Rust vinculado a la conversación, con validación de línea, mensaje original y participante de grupo.
- El selector deja de consultar el runtime Chromium en las líneas Rust; la lectura de reacciones sigue disponible en líneas Chromium.
- La guía de producción indica reconstruir la app y los conectores Rust conservando sus sesiones QR.

## 1.11.27 — Estado correcto de las líneas sin Chromium

- El panel consulta el servicio del piloto y los servicios migrados con la configuración de cada línea.
- La guía de producción incluye el overlay obligatorio que inyecta el mapa y los tokens de WhatsApp 2 y 4 al CRM.
- Añade regresiones para reconocer el piloto, validar las líneas y revisar el mapeo del Compose.

## 1.11.26 — Stickers en WhatsApp 2 y 4 sin Chromium

- La publicación actualiza la app y reconstruye explícitamente los conectores Rust de WhatsApp 2 y 4, que usan un Compose separado del piloto.
- Cada línea conserva su sesión en el volumen persistente al recrear el contenedor; no requiere migración de MariaDB ni volver a escanear el QR.
- Versiona la imagen de los conectores migrados para poder desplegar y revertirlos de forma clara.

## 1.11.25 — Envío de stickers por WhatsApp-Rust

- Habilita el envío de stickers WebP estáticos y animados por las líneas sin Chromium, con límite de 100 KiB y 500 KiB respectivamente.
- El conector Rust sube el sticker como media nativa de WhatsApp y confirma el mensaje antes de registrarlo como enviado en el CRM.
- Actualiza la guía de operación y la documentación de migración.

## 1.11.24 — Fin correcto de historial WhatsApp

- Trata una página repetida sin IDs nuevos como fin del historial disponible, conserva los mensajes importados y guarda el checkpoint del chat.
- Evita instalar Chromium cuando WhatsApp Web está apagado, incluso si la recuperación de adjuntos Rust sigue habilitada.
- Añade una regresión que verifica el cierre completo tras importar la última página.

## 1.11.23 — Diagnóstico seguro de historiales WhatsApp

- Añade detalle técnico saneado a los chats históricos que agotan los reintentos; oculta JID, teléfonos, correos y URL.
- Verifica con una prueba que la causa se registre sin exponer identificadores ni enlaces.

## 1.11.22 — Recuperación histórica de WhatsApp

- Evita que un fallo del contador auxiliar de no leídos deje sin checkpoint un historial ya importado.
- Distingue en los logs si un chat pendiente falló durante lectura, sincronización auxiliar o guardado del checkpoint, sin registrar identidad ni contenido.

## 1.11.21 — Corrección de saludo de Irene y migración sin Chromium

- Restaura el saludo inicial y la pregunta de plataforma que ya define el árbol, sin duplicarla cuando está configurada en el saludo.
- Impide respuestas informativas sin contexto comercial aprobado y mantiene el escalado interno en esos casos.
- Actualiza Irene a `2.0.2-strbx-commercial.28`; conserva el trabajo de migración Rust y retirada de Chromium de `1.11.20`.

## 1.11.20 — Retirada segura de Chromium

- Permite apagar el runtime WhatsApp Web después de la migración, sin cambiar el transporte global ni las líneas Rust.
- La imagen de la aplicación deja de instalar Chromium.
- Añade una prueba de que las cuentas Rust no intentan reanudar las sesiones antiguas al arrancar.

## 1.11.19 — Recuperación de adjuntos históricos

- Limita a un intento la recuperación masiva de adjuntos y conserva los reintentos normales bajo demanda.

## 1.11.18 — Memoria de la recuperación histórica

- Acota las descargas de adjuntos durante la importación para proteger el proceso del CRM.

- Permite reintentar adjuntos históricos pendientes de las líneas autorizadas.

## 1.11.17 — Lotes de recuperación histórica

- Procesa chats y mensajes históricos con concurrencia limitada y conserva el avance por chat.

## 1.11.16 — Recuperación histórica con menos consultas

- Prioriza los chats individuales y reutiliza la identidad del chat durante la importación.
- Limita las lecturas simultáneas y evita volver a encolar todos los adjuntos antiguos.

## 1.11.15 — Lectura incremental de historiales grandes

- Recupera el historial por páginas pequeñas y permite reabrir una sesión anterior autorizada en modo de solo lectura.
- Evita cerrar el navegador histórico por una demora de la comprobación de conexión.

## 1.11.14 — Recuperación reanudable del historial QR

- Guarda el avance por chat y reintenta lecturas fallidas sin repetir las completadas.
- La recuperación histórica puede continuar mientras las líneas nuevas atienden los mensajes.

## 1.11.13 — Lectura paralela del historial QR

- La migración consulta hasta cuatro chats por sesión y evita repetir lecturas completas al ampliar el historial.
- Una sesión sin chats cargados queda pendiente de reintento.

## 1.11.12 — Migración de sesiones QR sin Chromium

- Las líneas autorizadas conservan sus conversaciones y envían desde su identidad original.
- Se incorpora una sincronización histórica previa al cambio y se preservan las sesiones anteriores para recuperación.
- Se admiten grupos, mensajes del teléfono, archivos, citas y mensajes estructurados en el conector migrado.


## 1.11.11 — Conservación y deduplicación de adjuntos

- Los adjuntos con ID único se publican de forma inmutable para permitir deduplicación física segura.
- Herramientas de deduplicación y migración verificada a almacenamiento S3 compatible. La migración requiere configurar un bucket.


## 1.11.10 — Recuperación de ventas del chat

- El perfil permite verificar con Streaming Box y recuperar entregas individuales sin registro, sin realizar cobros ni enviar mensajes.
- Las cuentas muestran sus identificadores y el perfil cuando consta en la entrega. Las recuperaciones no disparan recordatorios vencidos.


## 1.11.9 — Recepción de la línea sin Chromium

- El piloto conserva los identificadores LID de WhatsApp y resuelve el teléfono cuando está disponible.
- El estado conectado comprueba que la sesión esté lista. El conector registra resultados de recepción sin guardar contenido ni números en los logs.
- Sin cambios de base de datos ni de otras líneas.

## 1.11.8 — Cierre seguro si falta el árbol de Irene

- Si el perfil comercial no tiene el bloque del árbol de decisiones, Irene ya no recurre al modelo abierto: guarda silencio y deja el chat para atención humana.
- Endurecimiento adicional de `1.11.7`; sin migración. Actualiza Irene a `2.0.2-strbx-commercial.27` y recrea `app` y `agent`.

## 1.11.7 — Respuestas comerciales ceñidas al árbol

- Irene ya no inventa ejemplos de plataformas ni preguntas fuera del árbol; las aclaraciones neutrales salen únicamente de las ramas del CRM y usan opciones mencionadas por el cliente.
- Una consulta ambigua como «de fútbol» no provoca que sugiera Disney con ESPN. Sin una regla o dato aprobado, el chat queda en silencio y pasa a atención humana.
- El agente y la API del CRM bloquean anuncios indirectos como «lo dejo anotado para que el dueño lo revise contigo» antes de enviarlos.
- No agrega preguntas ni presentaciones a un saludo configurado, y no inventa uno si falta.
- Actualiza Irene a `2.0.2-strbx-commercial.26`. Sin migración de base de datos; recrea `app` y `agent`.

## 1.11.6 — Reactivación segura tras un nuevo mensaje

- Si la IA quedó pausada por una respuesta manual, o por el modo manual anterior sin handoff, el siguiente mensaje nuevo del cliente vuelve a activar el chat y se despacha a Irene.
- Una pausa explícita posterior, soporte, handoffs del agente, contactos excluidos, grupos, líneas pausadas y No disponible conservan su prioridad.
- No se reproduce el historial: se entrega únicamente el nuevo mensaje entrante.
- Sin migración; recrea solo `app`. Irene no cambia de versión.

## 1.11.5 — Confirmación de disponibilidad de Spotify

- Cuando preguntan si hay cuentas de Spotify/Spoty, Irene abre la respuesta con «Sí.» y conserva únicamente la respuesta rápida aprobada.
- La confirmación requiere stock vigente, tarifa y plantilla; si falta cualquiera, guarda silencio y escala.
- Spotify conserva su plan aprobado de un mes; Irene no agrega precios ni ofertas de varios meses.
- Actualiza Irene a `2.0.2-strbx-commercial.25`. Sin migración de base de datos; recrea `app` y `agent`.

## 1.11.4 — Stock visible al consultar plataformas

- Restaura el conteo de inventario junto a cada plataforma del selector de ventas.
- Consulta los conteos en segundo plano con una sola sesión de Streaming Box y concurrencia limitada; el modal sigue abriendo sin esperar el inventario completo.
- Al seleccionar una plataforma, vuelve a validar su stock en tiempo real antes de elegir la cuenta y vender.
- Sin migración de base de datos; recrea solo `app`.

## 1.11.3 — Escalado silencioso ante dudas de garantía

- Si el cliente cuestiona una garantía en una conversación de venta, Irene deja el chat en silencio y lo escala internamente; ya no permite que el modelo confirme garantías por inferencia.
- Si el modelo intenta retractarse o decir que un precio, garantía o condición comercial no está confirmado, el agente y la API del CRM retienen ese texto, pausan la IA y generan atención humana sin informar al cliente del escalado.
- Los pasos de compra no se envían después de una retractación comercial; el dueño retoma el chat.
- Actualiza Irene a `2.0.2-strbx-commercial.24`. No requiere migración de base de datos.

## 1.11.2 — Consulta de ventas más rápida y Disney con ESPN

- El modal de venta carga la sesión y el catálogo en una sola sesión autenticada de Streaming Box; deja de abrir y cerrar una sesión por plataforma antes de mostrar la pantalla.
- El stock se consulta cuando eliges una plataforma. El modal ya no espera el inventario de todas las plataformas para abrir.
- «Disney con ESPN» usa el mismo producto Disney, tarifa y respuesta rápida activos en el CRM; no se interpreta como combo ni como otra plataforma. Disney sin ESPN conserva su regla de escalado.
- El inventario se vuelve a validar en Streaming Box al consultar la plataforma y antes de confirmar la venta.

## 1.11.1 — Irene y escalado silencioso

- El agente se presenta como Irene en el CRM y en su perfil; el proveedor/modelo de lenguaje sigue siendo el configurado en Ajustes → IA.
- Reemplaza la instrucción heredada de handoff para que sea una acción interna y silenciosa. No anuncia al cliente que lo atenderá el dueño o el equipo.
- Bloquea en el agente y en el CRM promesas de escalado y atajos internos como `/proceso`; pausa la respuesta y deja el chat para atención humana.
- Migra los perfiles predeterminados `Asistente` y `Nea` a `Irene`. Migración aditiva `0029_irene_agent_identity`.

## 1.11.0 — Respuestas del agente más confiables

- Revisa los turnos aceptados por el agente: espera 10 minutos, reintenta hasta dos veces sin duplicar el mensaje y pasa el chat a atención humana si sigue sin respuesta. Los reintentos automáticos usan una marca distinta a la reactivación manual.
- La bandeja muestra el motivo del escalado en un aviso breve que se desvanece a los 20 segundos; también queda indicado en el perfil del chat.
- El contexto del agente incluye mensajes recientes enviados manualmente por el equipo, y los recordatorios automáticos dejan de contarse como evidencia de respuesta humana.
- Ajusta la ventana de agrupación: hasta 8 segundos para saludos, mensajes cortos, anuncios y adjuntos; conserva el valor configurado normal para mensajes completos.
- Correlaciona respuestas de texto y códigos Netflix con el turno para evitar reintentos duplicados.
- Incluye las ventas/renovaciones idempotentes de 1.10.149. Migración aditiva `0028_reliable_agent_turns`; requiere primero la API de Streaming Box `1.1.5` con `069_admin_operation_idempotency`. Mantiene la base Nea `2.0.2`, con adaptación Strbx `.21`.

## 1.10.149 — Ventas y renovaciones reanudables

- Mueve las operaciones de Streaming Box al backend del CRM y agrega claves idempotentes también en la API para no repetir cobros ante timeouts.
- Conserva cifrado el texto de entrega mientras se completa la operación, lo elimina al registrarla y correlaciona el mensaje de WhatsApp para no duplicarlo.
- Registra venta, recordatorios y estado final juntos; las renovaciones siguen ligadas a la suscripción del cliente.
- Migración aditiva `0027_same_vapor`; requiere desplegar primero la API compatible con la migración `069_admin_operation_idempotency`.

## 1.10.148 — Recordatorios agrupados por conversación

- Agrupa en un solo mensaje los recordatorios pendientes y vigentes del mismo chat, también los que ya estaban programados antes de esta versión.
- Verifica cada pedido con Streaming Box; omite los no disponibles y deja el grupo en revisión si alguna consulta no se puede confirmar.
- Resalta plataformas y vencimientos con negrilla de WhatsApp. Sin migración; recrear solo `app`.

## 1.10.147 — Renovar la suscripción correcta

- El endpoint de Streaming Box recibe el ID de suscripción, no el ID del pedido de compra.
- El perfil mantiene ambos identificadores separados para renovar la suscripción del cliente y actualizar su seguimiento de compra.
- Sin migración; recrear solo `app`.

## 1.10.146 — Renovar la cuenta que ya usa el cliente

- El botón Renovar consulta la renovación del pedido existente en Streaming Box, sin seleccionar ni consumir inventario nuevo.
- Tras la confirmación de la API, envía al chat el `deliveryMessage` completo devuelto por Streaming Box.
- Actualiza el seguimiento del CRM con la nueva fecha de vencimiento confirmada por la API, conservando la cuenta y la suscripción del cliente.
- Sin migración; recrear solo `app`.

## 1.10.145 — Fecha actualizada al renovar

- Cuando Streaming Box confirma una renovación conservando el ID de suscripción, el CRM actualiza el vencimiento de Códigos y reinicia el recordatorio para la nueva vigencia.
- Un reintento del mismo pedido conserva su estado; la renovación solo se acepta en la misma conversación y línea de WhatsApp.
- Sin migración; recrear solo `app`.

## 1.10.144 — Inicio y resultados resumidos

- La entrada del CRM muestra un resumen con ventas confirmadas, renovaciones observadas, conversaciones y escalados; cada indicador abre su detalle.
- Resultados separa Resumen, Ventas, Renovaciones, Anuncios y Agente en pestañas con el mismo filtro de periodo.
- Conserva los tokens y la paleta actual. Sin migración; recrear solo `app`.

## 1.10.143 — Reacciones visibles al volver al chat

- Al abrir una conversación se consultan en lote las reacciones de los mensajes cargados y se vuelven a mostrar desde WhatsApp Web.
- La lectura consulta directamente la colección de reacciones de WhatsApp y no depende del indicador `hasReaction` que puede quedar desactualizado en un objeto de mensaje.
- Sin migración; recrear solo `app` y conservar las sesiones WhatsApp Web.

## 1.10.142 — Paleta azul cálida

- Sustituye las superficies verdes por una paleta azul pizarra suave en los temas claro y oscuro.
- Suaviza el azul principal y las burbujas de chat para reducir el brillo sin perder contraste ni los colores semánticos de estado. El azul predeterminado anterior adopta el tono nuevo.
- Sin migración; recrear solo `app`.

## 1.10.141 — Colores y lectura de la bandeja

- Renueva los tonos claros y oscuros con superficies cálidas y verdes suaves; mantiene el acento configurable y el contraste de estados y navegación.
- La bandeja reduce separadores y muestra burbujas y adjuntos más cómodos; el campo de respuesta y los filtros usan superficies más suaves.
- Los audios incluyen un control accesible para alternar 1×, 1,5× y 2× sin interrumpir su reproducción.

## 1.10.140 — Archivos entrantes en la línea Rust

- La línea sin Chromium recibe imágenes, audios, videos, documentos y stickers individuales de hasta 16 MiB y los muestra en la Bandeja; permite enviar imágenes, audios, videos y documentos de ese tamaño.
- Los archivos disponibles se comparten con el agente mediante el acceso protegido del CRM y siguen las reglas existentes. Si un archivo supera el límite, se muestra el motivo y se deja pendiente.
- El CRM espera la confirmación del servicio de envío durante el tiempo que este concede a WhatsApp, evitando cortar la consulta a los cinco segundos.
- Requiere actualizar el CRM y el servicio Rust, conservando la sesión cifrada. Las citas, los grupos y los stickers salientes siguen pendientes.

## 1.10.139 — Recuperar chats sin revertir pausas

- La reactivación de chats antiguos de la línea Rust distingue las pausas por conversación de los cambios globales del agente.
- Conserva una pausa individual explícita como último control, el handoff, la pausa del contacto y cambios concurrentes.

## 1.10.138 — Automatizaciones en la línea sin Chromium

- Los mensajes individuales de texto de +57 324 776 0836 pasan por el flujo normal: IA, saludo, ausencia, códigos y automatizaciones configuradas.
- Se respetan la pausa del contacto/chat, la atención humana y las reglas comerciales existentes. Los chats apagados únicamente por el modo manual anterior se rehabilitan al recibir el próximo mensaje; las pausas explícitas se conservan.
- Los recordatorios futuros que fallaron por la restricción anterior pueden reintentarse cuando la sesión Rust está conectada y el pedido sigue activo según la API.
- Grupos y adjuntos continúan fuera del piloto. Sin migración; recrear solo `app`, conservando el contenedor y la sesión Rust.

## 1.10.137 — Conectar la nueva línea sin Chromium

- Configuración → WhatsApp muestra un panel separado para vincular +57 324 776 0836 con el piloto WhatsApp-Rust.
- Los textos entrantes aparecen en la Bandeja y las respuestas manuales salen por la misma línea. La cuenta queda bloqueada para IA y automatizaciones, incluidos saludos, códigos y recordatorios.
- Chromium no inicia, administra ni elimina la cuenta Rust. Se conserva una sesión cifrada SQLCipher en un volumen separado.
- Migración aditiva: añade el conector de transporte a las cuentas WhatsApp existentes con valor predeterminado `web`.
- La función se habilita explícitamente en el servidor con el perfil Compose `whatsapp-rust`; el QR real se vincula desde Configuración → WhatsApp.

## 1.10.136 — Excluir CapCut Pro de recordatorios

- No se generan ni envían recordatorios automáticos para **CapCut Pro - (1 Dispositivo)**. Los recordatorios pendientes o en revisión de ese plan se omiten antes del siguiente envío.
- Otras variantes de CapCut conservan su comportamiento.
- Sin migración; recrear solo `app`.

## 1.10.134 — Cerrar ambigüedades del agente

- Los pedidos ambiguos de número/cuenta y las frases de pago negadas pasan a revisión humana sin enviar datos ni caer en una respuesta comercial.
- Las dudas sobre datos personales de una cuenta existente se escalan; las preguntas generales de producto siguen al modelo con el conocimiento aprobado.
- Se compactaron las instrucciones comerciales para respetar el límite del editor sin quitar las reglas de privacidad ni las condiciones de escalado.
- Sin migración; recrear `app` y `agent`.

## 1.10.133 — Mejor comprensión del agente y recordatorios

- El agente responde preguntas informativas con datos expresos de la guía aprobada, comprende mejor variaciones naturales y aclara opciones ambiguas sin cotizar por suposición.
- Los escalados automáticos dejan un aviso visible con causa general, botón para abrir el chat y sonido distinto que respeta el control de sonido de la Bandeja.
- La IA puede leer contenido no sensible de imágenes; comprobantes, accesos, soporte de cuentas y datos comerciales sin confirmar siguen en revisión humana y sin aviso al cliente.
- No genera recordatorios para ChatGPT Cuenta Personal - Sin garantía, YouTube Music, YouTube Premium ni las suscripciones excluidas por ID.
- Sin migración de base de datos; requiere recrear `app` y `agent`.

## 1.10.132 — Validar pedido antes de enviar recordatorios

- Antes de enviar, consulta la API administrativa de Streaming Box y exige que coincidan pedido/suscripción y estado activo.
- Omite los recordatorios de pedidos ausentes, vencidos, cancelados o pendientes; si la API no confirma el estado, quedan para revisión y no se envían.
- Resultados muestra el total omitido por pedido no disponible en el periodo programado. Sin migración; recrear solo `app`.
- Soporte desde el chat identifica las cuentas activas vinculadas: completa el ID si hay una, permite elegir si hay varias y conserva la entrada manual si no puede identificarlas.

## 1.10.131 — Mostrar solo cuentas activas en Códigos

- El selector de cuentas de la conversación excluye suscripciones vencidas; considera activa una cuenta que vence hoy o después, según la fecha de Bogotá.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.127 — Excluir suscripciones de recordatorios

- Las suscripciones 8420, 8491, 8439, 8486, 8376, 8386 y 8427 no generan ni envían recordatorios.
- Los recordatorios pendientes o en revisión de esos IDs se omiten; las ventas permanecen en el historial del cliente.
- Sin migración; recrear solo `app`.

## 1.10.126 — Renovar la plataforma exacta

- Al renovar, prioriza el nombre exacto de la plataforma comprada; ya no confunde Netflix con variantes como Netflix Miembro Extra.
- Si hay duplicados con el mismo nombre exacto, conserva la selección manual para evitar renovar un producto equivocado.
- Sin migración; recrear solo `app`.

## 1.10.125 — Entrega tras confirmar pedido de renovación

- El CRM solo continúa si Streaming Box confirma la operación con `ok: true`.
- Después de esa confirmación envía al chat el mensaje de entrega devuelto por la API, aunque falle el registro interno; el registro se puede reintentar sin duplicar el mensaje.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.124 — Renovar desde el perfil del cliente

- Cada cuenta del historial tiene una acción **Renovar** que abre el flujo de venta con la plataforma y duración anteriores, consultando precios y stock vigentes.
- La acción usa el flujo de venta y registro ya existente; muestra que crea un pedido nuevo y no modifica la suscripción anterior. No cobra hasta la confirmación del operador.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.122 — Desplazamiento del historial de Aprendizaje

- El panel de Aprendizaje ocupa la altura disponible del CRM para poder bajar por todas las fechas del historial.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.121 — Pendientes por tiempo de espera

- Dentro de cada prioridad, muestra primero las conversaciones que llevan más tiempo esperando respuesta.
- Incluye el ajuste responsive de Aprendizaje de 1.10.120. Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.120 — Responsive en Aprendizaje

- Las secciones de Aprendizaje se ajustan a móviles y pantallas estrechas; textos largos y evidencia ya no fuerzan desbordamiento horizontal y las acciones se acomodan al ancho disponible.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.119 — Pendientes en orden descendente

- Pendientes de atención ordena los chats por el último mensaje recibido, del más reciente al más antiguo, dentro de cada prioridad.
- Se elimina el cálculo de fecha del mensaje pendiente más antiguo que ya no se usa para ordenar.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.118 — Perfil del cliente en la Bandeja

- El panel lateral agrupa ventas/cuentas, citas y recordatorios activos en secciones desplegables cargadas al abrir el perfil.
- Propietarios y administradores pueden desactivar desde el perfil recordatorios pendientes o en revisión; un aviso en envío no se puede cancelar.
- No expone credenciales de las cuentas. Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.117 — Producto correcto en recordatorios de equivalencias

- Los recordatorios muestran el producto que se vendió, aunque se haya entregado una cuenta equivalente de otra duración.
- La fecha de vencimiento conserva los días del plan cobrado.
- Sin migración de base de datos.

## 1.10.116 — Limpieza de dependencias

- Retira `@dnd-kit/sortable`, que no se utilizaba; el kanban conserva `@dnd-kit/core`.
- Incluye Chromium en la imagen final para que WhatsApp Web no lo descargue en cada arranque.
- Sin cambios de comportamiento ni migración de base de datos.

## 1.10.115 — Medición de recordatorios y texto renovado

- Resultados muestra avisos enviados, respuestas en 7 días y renovaciones asociadas en 30 días, con tasas por plataforma y plazos recientes en seguimiento.
- El recordatorio usa el nombre de la plataforma realmente entregada, incluso cuando se aplicó una equivalencia por falta de stock, además de un saludo más cálido con emojis.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.114 — Personalización y exportación de conversaciones

- La Bandeja permite elegir entre seis temas de color y guardar un fondo personalizado por conversación en el navegador actual.
- Se puede exportar todo el historial de un chat como TXT; los adjuntos se identifican por tipo y nombre, sin incrustar sus archivos.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.113 — Código temporal desde la guía existente

- Ya no se envía una guía simplificada aparte. Al mandar desde el CRM los pasos completos de Netflix que usa el negocio, el código queda autorizado por 30 minutos en ese chat.
- Si el cliente responde **CÓDIGO**, la automatización consulta la acción Netflix **Temporal**. La guía se consume una vez y se conserva el límite automático de 30 días por pedido.
- Solo cambia la app; sin migración ni cambios al agente.

## 1.10.112 — Seguimiento de códigos, renovaciones y notificaciones

- Administración puede enviar una guía que autoriza al CRM a buscar un solo código temporal de Netflix en el mismo chat durante 30 minutos.
- Pendientes distingue renovaciones, soporte, pausas y cotizaciones detenidas por stock sin confirmar. Las renovaciones muestran los datos del pedido anterior cuando se identifica uno.
- El botón de notificaciones de la bandeja activa o silencia el sonido, detiene el tono actual y recuerda la preferencia en ese navegador.
- Requiere actualizar `app` y `agent`. Sin migración.

## 1.10.111 — Fecha correcta en pendientes de atención

- La hora y el tiempo de espera de cada pendiente corresponden al mensaje mostrado; la cola sigue priorizando la solicitud sin respuesta más antigua.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.110 — Navegación entre imágenes del chat

- La vista ampliada permite pasar por las imágenes disponibles del chat con flechas laterales o las teclas izquierda/derecha; muestra la posición actual y desactiva la flecha al llegar a un extremo.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.109 — Menú compacto de mensajes

- Los tres puntos aparecen al pasar el cursor o enfocar un mensaje; al pulsarlos se abre directamente el menú de acciones, sin mostrar la fila de emojis rápidos.
- Las reacciones siguen disponibles en **Más reacciones**. En pantallas táctiles, los tres puntos permanecen visibles para poder abrir el menú.
- Sin migración ni cambios al agente; recrear solo `app`.

## 1.10.108 — Código Netflix una vez por pedido

- El bot solo puede pedir un código temporal por pedido una vez durante los 30 días posteriores al primer intento, aunque el pedido tenga más suscripciones o llegue desde otro chat.
- El límite es propio de la automatización del bot; las solicitudes manuales desde **Códigos** continúan permitidas.
- Una repetición no consulta Streaming Box ni envía otro mensaje. El pedido queda para atención humana en silencio.
- Migración aditiva MariaDB `0025_codigo_netflix_una_vez_por_pedido` conserva los bloqueos recientes existentes.

## 1.10.107 — Migración compatible de códigos Netflix

- Se separan las tres sentencias de la migración `0024_automatizacion_codigos_netflix` con los delimitadores que requiere el migrador Drizzle para MariaDB.
- Recrear `app` para completar la activación automática de códigos.

## 1.10.106 — Solicitud automática de códigos Netflix

- En Códigos, administración puede guardar cifrada una cuenta Streaming Box y activar o pausar la automatización.
- Tras indicarle al cliente que escriba **CÓDIGO**, el agente consulta solo una suscripción Netflix vigente vinculada a ese chat. El CRM envía el OTP por la misma línea; el contexto del agente oculta los dígitos. Un candado atómico evita repetir solicitudes a la misma suscripción durante cinco minutos.
- Sin cuenta única, conexión válida o entrega confirmada, el cliente no recibe avisos de revisión y el chat queda para atención humana. No se reintenta una consulta incierta.
- La barra de reacciones ya no intercepta clic derecho/copiar y aparece sobre el mensaje, fuera del texto.
- Migración MariaDB `0024_automatizacion_codigos_netflix`. Recrear `app` y `agent`; guardar la conexión de Streaming Box desde **Códigos** para activarla.

## 1.10.105 — Acciones rápidas en mensajes

- Al pasar el cursor o enfocar un mensaje de WhatsApp aparecen seis reacciones rápidas y un menú con responder, más reacciones y descargar medios disponibles.
- En pantallas táctiles se puede abrir la barra tocando el mensaje, también sobre controles de audio.
- Editar y eliminar aparecen solo cuando aplican las reglas existentes de WhatsApp.
- El filtro de chats no leídos ahora se identifica como **Pendientes por leer**.
- Sin migración. Recrear solo `app`.

## 1.10.104 — Claridad en pendientes y recordatorios

- Pendientes distingue mensajes sin leer de chats leídos que aún requieren atención y explica cuándo el cliente volvió a escribir después de marcarlos.
- Soporte de cuenta y códigos de acceso quedan identificados con más claridad, también en pantallas pequeñas; se mejora la lectura de vistas previas y estados.
- El resumen mensual por plataforma ahora filtra la lista del día y permite quitar el filtro.
- Sin migración. Recrear solo `app`.

## 1.10.103 — Acceso permanente a la recuperación de código Disney

- El campo para pegar un código recibido por correo queda visible al seleccionar Disney, aunque se recargue el CRM o el mensaje de timeout ya no esté en pantalla.
- Enviar sigue requiriendo una confirmación explícita y no genera otra solicitud de código.
- Sin migración. Recrear solo `app`.

## 1.10.102 — Recuperar código Disney después de un timeout

- Si la consulta de Disney falla pero el código sí llegó al correo, el operador puede pegarlo en el panel de Códigos.
- El código se envía al chat asociado solo después de pulsar el botón; no se vuelve a pedir al proveedor.
- La entrada acepta seis dígitos y no se almacena aparte; al enviarlo, queda como mensaje normal en el chat.
- Sin migración. Recrear solo `app`.

## 1.10.101 — Fondo ilustrado para las conversaciones

- El fondo del chat usa un patrón original de doodles de bajo contraste, inspirado en el papel tapiz de WhatsApp.
- Mantiene los colores y el contraste de las burbujas en los temas claro y oscuro.
- Sin migración de datos. Recrear solo `app`.

## 1.10.100 — Calendario compacto y resumen por plataforma

- El calendario aprovecha más ancho y reduce espacios y altura en las tarjetas.
- Se añade un resumen mensual por plataforma con programados, enviados, pendientes de revisión y omitidos.
- La lista diaria usa desplazamiento interno para mantener a la vista el calendario y sus controles.
- Sin migración de datos. Recrear solo `app`.

## 1.10.99 — Excluir recordatorios de YouTube Premium y Paramount

- No se programan ni muestran recordatorios automáticos de vencimiento para YouTube Premium ni Paramount.
- Se conservan los datos de venta y suscripción; los recordatorios existentes se cancelan sin borrar el historial.
- Sin migración de datos. Recrear solo `app`.

## 1.10.98 — Reanudar turnos pendientes de IA y cotizar combos de una unidad

- Devolver el control a la IA reenvía los mensajes pendientes con una marca de replay. El cerebro vuelve a evaluarlos sin duplicarlos en su historial.
- Un combo solicitado para una sola pantalla/unidad suma las tarifas vigentes confirmadas. Las cantidades mayores de combos se siguen escalando para revisión.
- Migración MariaDB `0023_replay_pending_dispatch` agrega la marca de replay al outbox.
- Recrear `app` y `agent`; no se toca ni reinicia WhatsApp.

## 1.10.96 — Recuperar cotizaciones con inventario verificado

- La disponibilidad del agente se obtiene del inventario real cada minuto, sin casillas manuales ni sesión abierta del navegador.
- La fuente reutiliza el lector de ventas desplegado, incluidos vencimientos y equivalencias; solo publica cantidades, nunca credenciales.
- Las lecturas caducan a los 150 segundos. Un fallo, otra organización o una modalidad/duración sin correspondencia no habilitan precios.
- Plataformas y precios muestra cantidades y hora de verificación. Las tarifas aprobadas y las pausas humanas se conservan.
- Sin migración. Instalar el servicio/timer de stock, configurar `COMMERCIAL_STOCK_PATH` y recrear solo `app`.

## 1.10.95 — Citar mensajes tras volver a vincular WhatsApp

- Las respuestas y stickers citados pueden referenciar mensajes guardados antes de volver a vincular el QR.
- La validación sigue comprobando que el mensaje citado pertenece al mismo chat de WhatsApp antes de enviarlo.
- Un intento de cita inválida ya no pausa la IA de esa conversación.
- Sin migración de datos. Recrear solo `app`.

## 1.10.94 — Escalar sin mensajes sobre falta de stock

- Las solicitudes sin stock confirmado se escalan en silencio; no se envía `/disponibilidad` ni avisos de revisión o atención personal.
- Se bloquean esas frases en la API de respuestas automáticas antes del envío a WhatsApp.
- El agente escala también en silencio ante tarifas/duraciones no aprobadas.
- Sin migración de datos. Recrear `app` y `agent`.

## 1.10.93 — Confirmar envíos Web y reparar el despacho MariaDB

- Los mensajes de texto de WhatsApp Web esperan la aceptación del servidor. Los aceptados se muestran como enviados; los rechazados muestran el error en vez de quedarse con el reloj.
- El despacho del agente concatena IDs con `JSON_ARRAY` parametrizado, compatible con MariaDB; se elimina el `CAST(... AS JSON)` que impedía encolar turnos.
- Sin migración de datos. Recrear solo `app`.

## 1.10.92 — Cotización protegida por stock confirmado

- El agente no cotiza plataformas ni combos sin stock confirmado; las solicitudes específicas se escalan al dueño y el catálogo oculta las plataformas no confirmadas.
- Ajustes → Plataformas y precios permite confirmar/desmarcar el stock tras revisar Inventario de ventas. Las importaciones comienzan desmarcadas.
- Migración MariaDB `0022_normal_cobalt_man` agrega `commercial_platform.stock_available`, con valor inicial seguro `false`.
- El estado de inventario se actualiza manualmente: el agente servidor no tiene la cookie de sesión que la API de ventas requiere para consultar inventario.

## 1.10.91 — Intención comercial, catálogo y aprendizaje diverso

- Comprobantes y pagos realizados preceden a confianza y cotización. Los saludos pendientes se descartan si ya hay una solicitud específica.
- HBO/Max reconoce `hbomax`. Catálogo automático de tarifas activas aprobadas, con disponibilidad pendiente de confirmar.
- Cuentas independientes de 2 a 10 se calculan con tarifa unitaria; pantallas/perfiles requieren aclaración. Una duración distinta o una consulta de prestaciones sin ficha aprobada pasa a revisión sin cotización incorrecta.
- Confianza y disponibilidad guardadas llegan al agente. Los pedidos múltiples conservan componentes y los pasos de cantidad mantienen proceso, pago y deduplicación.
- El aprendizaje del día anterior selecciona temas y resultados diversos, conserva el presupuesto y exige respuesta humana real para proponer reglas. Depuración reforzada antes de enviar muestras.
- Sin migración de datos. Recrear `app` y `agent`.

## 1.10.90 — Corregir bloqueo de chats en WhatsApp Web

- La corrección anterior llamaba a handlers de interfaz que abren un diálogo y esperan un objeto Chat; el CRM les enviaba un contacto y podía fallar con `isBusiness`.
- El CRM ejecuta ahora las acciones directas de bloqueo/desbloqueo sobre el contacto del chat activo, con el punto de entrada `ChatListBlock`.
- Sin migración de base de datos.

## 1.10.89 — Compatibilidad al bloquear chats

- Corregido el bloqueo y desbloqueo de contactos: WhatsApp Web retiró el helper que usaba `whatsapp-web.js` 1.34.7.
- El CRM usa los manejadores actuales de WhatsApp Web y conserva compatibilidad con el helper anterior.
- No requiere migración de base de datos.

## 1.10.88 — Indicadores compactos y chats ocultos

- La marca de Atención humana aparece como un icono amarillo con nombre accesible al enfocarlo o pasar el cursor.
- Se pueden ocultar conversaciones para toda la organización sin bloquearlas, archivarlas ni borrar mensajes; la acción se revierte desde Bandeja → Ocultos.
- Las conversaciones ocultas salen de Bandeja normal, búsqueda de mensajes y Pendientes hasta que se restauren.
- Migración MariaDB `0021_luxuriant_lila_cheney` añade únicamente `conversation.hidden_at`.

## 1.10.87 — Atención comercial y retomada de pendientes

- Pagos y aceptaciones naturales, Paramount+/Paramoun y paso de combo a producto individual.
- Contexto reciente del CRM para el agente; los cambios de control o mensajes nuevos invalidan respuestas y escalados anteriores.
- Bitácora de control/decisiones visible en el chat, motivos de no despacho y retomada explícita de pendientes, incluidos los anteriores al regreso.
- Spotify aprobado a 10.000 COP por 30 días; plantillas de confianza y revisión de disponibilidad sin promesas no verificadas.
- Saludo horario en el primer saliente comercial del día; avisos de sistema excluidos por metadatos/identidad de origen configurada.
- Suscripciones del chat en Códigos y bloqueo de operaciones simultáneas en las pestañas del navegador. Los soportes continúan en atención humana.
- Agente `2.0.2-strbx-commercial.11` y migración MariaDB `0020_mejoras_atencion`.

## 1.10.86 — Corregir la minimización del panel de códigos

- Corregido el modal que seguía visible al minimizar: la clase `flex` anulaba el atributo HTML `hidden`.
- Al minimizar queda solo el aviso flotante y el formulario permanece montado; la consulta/envío continúa, y se puede volver al resultado.

## 1.10.85 — Solicitud de códigos desde la conversación

- Se agregó minimizar la solicitud para volver al chat mientras se consulta y envía el código.
- El estado minimizado permite regresar al resultado y evita cerrar el panel mientras el envío sigue en curso.

## 1.10.84 — Reconocer Disney+ en consultas de compra

- «Disney +» con espacio se trata como el nombre Disney+, no como un combo incompleto que debe pasar a atención humana.
- Las combinaciones de plataformas identificadas conservan el cálculo de combos; una segunda plataforma desconocida sigue requiriendo intervención del dueño.
- El agente Nea se identifica como `2.0.2-strbx-commercial.10`.

## 1.10.83 — La IA retoma mensajes pendientes al reactivarla

- Al devolver el control a la IA, se despacha de inmediato la ráfaga entrante que sigue sin respuesta, para que el agente conteste con el contexto que conserva de la conversación.
- No se reenvía el historial completo ni se repiten turnos ya atendidos; si no hay mensaje pendiente, la IA queda lista para los nuevos.
- La interfaz confirma cuántos mensajes se pusieron en cola o explica por qué el agente no puede responder ese turno.

## 1.10.82 — Reactivar recordatorios detenidos por una suspensión

- Al recuperarse la misma sesión de WhatsApp, el worker devuelve a programación solo recordatorios futuros bloqueados por la suspensión.
- Los avisos con fecha pasada, líneas en atención manual/suspendidas y resultados de envío inciertos permanecen en revisión para evitar una ráfaga o duplicados.
- Se registra el comportamiento en el árbol de decisiones y en la guía operativa.

## 1.10.81 — Validación y vocabulario del día anterior

- En los detalles del chat, «Devolver control a la IA» retira la pausa y la atención humana para responder a mensajes nuevos. Confirma el resultado, muestra errores y conserva exclusiones de contactos, grupos y líneas.
- El agente reconoce `Netflis` y `neflitx`, y solicitudes como «te cancelo al mismo número» únicamente después de oferta/proceso y sin repetir pagos ya enviados.
- Reportes de servicio, inicio de perfil y plataforma desactivada pasan a soporte antes de cotizar, tanto en CRM como en el agente.
- Las propuestas de aprendizaje requieren evidencia legible para cada disparador al generarse, aprobarse y exportarse; no se usan entregas ocultadas ni ejemplos ajenos a la frase.
- Se documenta la revisión anonimizada completa del 6 de noviembre sin repetir el consumo de API del análisis diario ya completado.

## 1.10.80 — Contenido interactivo de WhatsApp

- Se recupera el texto de `caption` en mensajes interactivos sin archivo; ya no aparecen como `text` con el hilo vacío.
- Un texto realmente vacío se descarta antes de crear contactos, no leídos, notificaciones o turnos automáticos. Se conservan adjuntos y citas.
- Actualizar chat recupera el texto disponible de registros vacíos anteriores sin duplicar mensajes, cambiar no leídos ni responder a entradas antiguas.
- Los registros aún sin contenido muestran una explicación y una indicación para actualizar el chat.

## 1.10.79 — Tarifas centralizadas y combos

- Ajustes → Plataformas y precios permite agregar, editar y desactivar tarifas COP y duraciones, con alias y respuesta rápida vinculada.
- Las respuestas rápidas resuelven precio y duración desde ese catálogo; las condiciones aprobadas se conservan.
- El agente suma dos a diez plataformas sin descuentos implícitos, reconoce plataformas nuevas y evita repetir el mismo combo. Consulta las tarifas en cada turno y guarda silencio si no puede verificarlas.
- Soporte, pagos, revendedores, pausas humanas y restricciones de línea conservan prioridad.

## 1.10.78 — Corrección de la acción masiva de pendientes

- «Marcar todos» envía el discriminador `snapshot` que espera la API; evita el error de validación y permite cerrar el lote actual tras confirmar.

## 1.10.77 — Organización y atención masiva de pendientes

- La bandeja agrupa por códigos, soporte y conversaciones por responder, manteniendo la prioridad y paginación.
- Permite seleccionar chats entre páginas o marcar todos los pendientes actuales de 30 días como atendidos, previa confirmación.
- La marca se vincula al mensaje entrante exacto; un mensaje nuevo vuelve a aparecer. No envía mensajes ni modifica la atención del agente, etapa, etiquetas o estado del chat.

## 1.10.76 — Destinatario QR sin conversiones de Cloud API

- Los envíos QR usan la identidad LID/JID de la conversación antes que el teléfono.
- Si solo hay teléfono, conservan el número argentino con 549; la conversión específica de Meta queda limitada a Cloud API. Evita `No LID for user` al responder estos chats.
- Se conserva la línea original, sin reenvíos automáticos ni cambios en las guardas de atención manual.

## 1.10.75 — Mejoras de atención del 6 de noviembre

- El agente reconoce llave, giro y depósito tras oferta/proceso; conserva negaciones, pagos realizados y soporte para el dueño.
- Las consultas por alternativas no cotizan plataformas excluidas; las esperas breves conservan el paso y las reactivaciones pasan a posventa.
- Primer saludo horario unificado y cancelación de preguntas obsoletas si el cliente ya indicó plataforma, sin entrega ficticia ni pausa del nuevo turno.
- Cola de pendientes en Bandeja, 20 por página, prioridad de códigos/soportes y acceso al chat; incluye avisos de ausencia sin atender y conserva todas las pausas.
- Aprendizaje bloquea disparadores genéricos, marcadores anonimizados y atajos de soporte al generar, aprobar y exportar. WhatsApp 4 conserva atención manual.

## 1.10.74 — Disponibilidad compacta en el lateral

- Se retira la franja superior y se integra un botón con icono y estado en la barra lateral, también contraída.
- El aviso y la acción para activar/desactivar aparecen en un panel pequeño solo al pulsar; cierre con Escape, fuera del panel o su botón.

## 1.10.73 — Botón No disponible

- Control global para activar el aviso de ausencia al descansar y volver a disponible, con estado persistente y vista móvil.
- Un aviso por chat individual y activación, por la línea original; conserva exclusiones y no consulta a la IA.
- Pausa respuestas comerciales y saludos mientras está activo, sin modificar las pausas individuales ni la programación de recordatorios.
- Cancelación de avisos pendientes y turnos acumulados al regresar; entregas inciertas no se repiten automáticamente.

## 1.10.72 — Renovación de sesión en Códigos

- Una consulta de código rechazada por sesión vencida renueva las cookies y se repite una sola vez; no modifica límites de la plataforma.
- Si la sesión ya no puede renovarse, el panel permite reconectar sin perder el ID ni la plataforma.
- Bloqueo inmediato de consultas simultáneas; no se repiten errores de red, límites, ventas ni reemplazos de soporte.

## 1.10.71 — Soporte de cuentas y entrega de reemplazos desde el chat

- Se separan Códigos y Soporte en la cabecera; Soporte también aparece después de Ventas en el menú.
- Reportes con ID, descripción y evidencia de hasta 6 MB; seguimiento paginado y consulta por suscripción.
- La API existente decide elegibilidad y reemplazo; una resolución confirmada entrega automáticamente la cuenta al chat de origen.
- Registro durable por organización y ticket evita duplicados y cruces de destinatario; los resultados inciertos requieren revisar el historial sin repetir el reemplazo.

## 1.10.70 — Agente mejorado con los chats del día anterior

- Revisión de 685 mensajes de 84 chats individuales del 3 de noviembre; excluye grupos, revendedores y contactos personales.
- Cotiza hasta tres plataformas en un solo mensaje usando sus respuestas aprobadas, reconoce Amazon como Prime Video y conserva el contexto sin duplicar ofertas.
- Continúa con «Okay perfecto» y «Por fis»; reconoce solicitudes de pago como «Me envías para enviar el dinero» tras una oferta o proceso.
- Prioriza soporte sin repetir la plataforma, recuperación de cuentas, renovaciones y consultas de reventa; no aprende precios de las conversaciones.
- El aprendizaje diario omite mensajes con credenciales, licencias y archivos codificados antes de enviar evidencia al proveedor.
- Activación autorizada en las tres líneas conectadas, conservando pausas de conversaciones y descartando tareas anteriores al cambio.

## 1.10.69 — Detener intentos tras restricciones de WhatsApp

- El QR deja de renovarse después de tres reintentos y requiere una acción del operador; no inicia otro ciclo automáticamente.
- Las reconexiones fallidas consecutivas se limitan a tres y desactivan la preferencia persistente de conexión al agotarse.
- Los estados explícitos de bloqueo detienen la sesión al recibir el evento y se vuelve a validar su disponibilidad justo antes de enviar.
- Auditoría de la restricción de WhatsApp 4 y pausa operativa por ID y teléfono sin vencimiento automático.

## 1.10.68 — Mejora comercial con conversaciones recientes

- Configuración aprobada: atajos de Crunchyroll ($9.000), Paramount ($12.000) y HBO/Max ($9.000), todos por 30 días, disponibles para las respuestas comerciales de todas las líneas elegibles.
- Reconoce reportes reales de soporte, consultas iniciales, confirmaciones breves y variantes de solicitud de pago usando los atajos aprobados.
- Mantiene el contexto comercial con saludo horario, guarda silencio ante pagos realizados y agradecimientos, y registra correctamente los escalados del agente.
- Revisión anonimizada documentada y activación autorizada en todas las líneas conectadas, respetando pausas por conversación y sin reproducir mensajes anteriores.

## 1.10.67 — Chats por fecha de mensajes recibidos

- La Bandeja permite ver los chats individuales que escribieron hoy o en una fecha elegida, y quitar el filtro para volver al historial completo.
- Usa el día de Colombia y el historial de entrantes, excluye grupos y combina la fecha con búsqueda, etiquetas, etapas y no leídos.

## 1.10.66 — Continuidad de sesiones manuales

- El chequeo de salud permite hasta dos minutos de recuperación en los estados transitorios OPENING, PAIRING y TIMEOUT sin destruir el navegador vinculado.
- Una desconexión de red en una línea manual conserva y registra su causa; solo los estados de autenticación o revisión se muestran como tales.
- Pruebas de recuperación, vencimiento del margen y conservación de la pausa automática por línea.

## 1.10.65 — Corregir inicio de WhatsApp manual

- Las sesiones manuales usan el User-Agent de escritorio predeterminado para que WhatsApp Web no bloquee Chromium headless antes de mostrar el QR.
- WhatsApp 4 ya puede iniciar su vinculación; la línea permanece en modo manual y sin respuestas automáticas.

## 1.10.64 — Conexión manual estable de WhatsApp Web

- Las sesiones de atención manual tienen más tiempo para cargar WhatsApp Web y mostrar el QR en conexiones lentas.
- Se mantiene detenida la reconexión automática en líneas manuales cuando una sesión falla.

## 1.10.63 — Número de pago después del proceso

- Tras una oferta o `/proceso`, reconoce «¿A qué número?» y envía la respuesta rápida `/pago` configurada; luego pasa la atención al dueño.
- No infiere pagos sin contexto comercial, no confunde preguntas de soporte ni repite los datos después de haberlos enviado.
- Regla y conversación de ejemplo documentadas; pruebas de la secuencia completa y de casos que deben guardar silencio. Sin llamadas al modelo.
- APK Android actualizada a 1.10.63.

## 1.10.62 — Atención manual de WhatsApp sin depender de Meta

- Una línea puede conservar recepción y respuesta manual en el CRM con bot, saludos y recordatorios detenidos. Solo permite responder chats individuales iniciados por el cliente.
- La pausa de conexión puede tener fecha de fin: después se habilita conectar manualmente; no se inicia ni reintenta una sesión automáticamente.
- En ese modo se usa el User-Agent real de Chromium y la versión actual de WhatsApp Web, sin el identificador Chrome 101/Mac ni la caché HTML del conector.
- Se omiten los barridos de fotos, chats y stickers al vincular esa línea; conserva eventos entrantes y la actualización de un chat a petición.
- La restricción de la cuenta y la ausencia de nuevos bloqueos siguen pendientes de comprobar con el operador; estos cambios no garantizan que WhatsApp acepte un conector QR.
- APK Android actualizada a 1.10.62.

## 1.10.61 — Contención de restricciones por línea de WhatsApp

- Suspensión operativa por cuenta QR: bloquea navegador, reconexiones, envíos, turnos del bot y saludos de esa línea con motivo visible en Ajustes.
- Los recordatorios de una línea suspendida pasan a revisión y no se envían acumulados al reactivarla.
- Los rechazos de sesión y estados de bloqueo desactivan la reconexión también después de reiniciar; se desactiva la toma automática de sesiones en conflicto.
- La contención no elimina las restricciones de Meta ni garantiza que el conector QR deje de causarlas. La cuenta afectada requiere revisión y evaluación del transporte oficial.
- APK Android actualizada a 1.10.61.

## 1.10.60 — Cierre automático del soporte de códigos

- Después de enviar correctamente un código desde una conversación, el panel muestra una barra de cuenta regresiva y se cierra a los cinco segundos.
- Si la consulta o el envío falla, el panel permanece abierto para revisar el resultado.
- Se actualiza la APK Android a la versión 1.10.60.

## 1.10.59 — Saludos según la hora de Colombia

- La primera respuesta automática reconoce el saludo del cliente con «Buenos días», «Buenas tardes» o «Buenas noches» según la hora de Colombia.
- El saludo se añade al mismo mensaje y conserva sin cambios la respuesta rápida aprobada; no se repite si ya hubo una respuesta en el chat.
- Se registra el cambio del árbol de decisiones y se actualiza la APK Android.

## 1.10.58 — Enviar códigos desde soporte

- Al solicitar un código desde el soporte de una conversación, el CRM lo envía automáticamente a ese mismo chat por WhatsApp.
- El resultado conserva el código visible y muestra si el envío se completó o falló; en módulos fuera de un chat no se envía automáticamente.
- Se actualiza la descarga Android a la versión 1.10.58.

## 1.10.57 — Saludo correcto y soporte a clientes existentes

- Los mensajes iniciales de Marketplace como «¿Sigue estando disponible este artículo?» reciben el saludo configurado y no se escalan como petición de una persona.
- «Ya tengo Netflix con ustedes, pero se bloqueó» y reportes similares de problema, novedad o recuperación pasan a soporte antes de cotizar.
- Se actualiza el árbol canónico de decisiones y la descarga Android.

## 1.10.55 — Responder con stickers citados

- El selector de stickers permanece disponible al responder mensajes en chats vinculados a WhatsApp Web.
- Al enviar un sticker en ese modo, WhatsApp lo muestra como respuesta citada y el CRM guarda la referencia al mensaje respondido.
- Se actualiza la APK Android a la versión 1.10.55.

## 1.10.54 — Evitar cotizaciones duplicadas

- Si el cliente vuelve a mencionar la plataforma que ya recibió cotizada, no se repite el mismo precio ni sus condiciones; se puede seguir con otra plataforma o avanzar al proceso.
- La regla se añade al árbol canónico del agente y se publica con una APK Android actualizada.

## 1.10.53 — Reconocer falta de acceso como soporte

- «No tengo acceso/entrada a Netflix» y variantes con «ya» activan atención humana antes de la respuesta comercial; la IA no envía el precio.
- Se registra esta regla en el árbol canónico de decisiones y se actualiza la APK.

## 1.10.52 — Códigos de acceso desde soporte

- El botón del chat queda como **Soporte** y abre las herramientas de solicitud de códigos dentro de la conversación; si hace falta, primero pasa el chat a atención humana.
- El ID de cuenta o suscripción explícito del mensaje entrante más reciente se precarga en el formulario y se puede corregir antes de consultar.
- Se quitan las acciones para reactivar la IA desde la cabecera y el panel de detalles; al pasar el chat a soporte, el control de IA queda pausado.
- Se actualiza la descarga de Android a la versión 1.10.52.

## 1.10.51 — Normalización segura del análisis de IA

- Se normalizan alias y campos opcionales del JSON del proveedor antes de validar; solo se guarda una propuesta con activadores válidos, acción permitida y evidencia existente.
- La corrida fallida de v1.10.50 recibe una única repetición con esta normalización. No se aceptan acciones desconocidas ni propuestas sin evidencia.

## 1.10.50 — Formato confiable para aprendizaje diario

- Se reduce el tamaño de salida y se especifica un ejemplo JSON exacto para mejorar la validación del análisis.
- La corrida fallida de v1.10.49 podrá tener una última repetición con el formato corregido. El resultado indica si el reintento se agotó.
- El segmento informa si el proveedor devolvió JSON inválido o campos incompatibles, sin registrar la respuesta cruda ni datos del chat.

## 1.10.49 — Reintento diario de aprendizaje

- El análisis automático de conversaciones intenta una sola vez más el mismo día si la llamada inicial falla y ya pasó un ciclo de revisión. No repite indefinidamente llamadas facturables.
- El segmento Aprendizaje distingue errores de configuración/proveedor de fallos internos de lectura o procesamiento.
- Conserva el análisis incremental: solo el día anterior, chats individuales de WhatsApp y revisión manual antes de aprobar reglas.

## 1.10.48 — Corrección de migración del aprendizaje

- Se acorta el nombre de la clave foránea para respetar el límite de MariaDB y completar la migración sin pérdida de datos.
- El migrador ahora registra el tipo y código del error sin imprimir credenciales de conexión.
- Se actualiza el APK firmado para mantener sincronizada la descarga móvil con la versión web.

## 1.10.47 — Aprendizaje diario supervisado de conversaciones

- Se agrega **Agente → Aprendizaje** para analizar una vez al día los chats individuales de WhatsApp del día anterior con intervención humana; grupos, pruebas, revendedores y contactos personales quedan fuera.
- Los ejemplos se anonimizan y el análisis se limita a 12 conversaciones y 750 tokens de salida. Las reglas quedan como propuestas y no cambian respuestas hasta que el dueño las aprueba.
- Las reglas aprobadas se aplican mediante coincidencias de frases y respuestas rápidas guardadas, conservando prioridad para soporte y el árbol comercial fijo.
- Se añaden índices de fecha para leer mensajes del día sin escanear de nuevo el historial sincronizado.

## 1.10.46 — Activar y reactivar soporte desde el chat

- El botón de soporte ya no queda deshabilitado cuando la conversación está en atención humana.
- En ese estado permite reactivar la IA; en los demás chats permite pasar a soporte y pausar la IA.

## 1.10.45 — Buscar dentro de las conversaciones

- La búsqueda de la Bandeja encuentra palabras y frases en los mensajes del historial, además de contactos y teléfonos.
- Cada coincidencia abre la conversación en el mensaje encontrado y permite avanzar o retroceder por el historial cercano.
- MariaDB usa un índice de texto completo para reducir el costo de buscar en miles de conversaciones.

## 1.10.44 — Soporte de cuenta antes que cotización

- Los mensajes que incluyen un ID de cuenta o informan problemas de acceso pasan a soporte en todas las líneas; la IA se pausa y no envía precios ni respuestas rápidas.
- Se añade una protección antes del envío para impedir respuestas comerciales si el chat ya contiene una solicitud de soporte.

## 1.10.43 — Reutilizar la sesión al abrir la app

- La APK abre la bandeja, incluso al restaurar una pantalla de login antigua, para reutilizar la cookie recordada y pedir login solo si la sesión expiró.

## 1.10.42 — Compositor visible con el teclado móvil

- La Bandeja ajusta su alto al viewport visible del teléfono para mantener el campo de respuesta sobre el teclado.

## 1.10.41 — Corregir la instalación de Android

- El APK de producción usa una firma de publicación estable y conserva el certificado del APK ya distribuido.
- `versionName` y `versionCode` se derivan de la versión del CRM para que Android acepte las actualizaciones.
- El enlace de descarga cambia con cada release para evitar APK obsoletas en caché.

## 1.10.40 — Cerrar el registro público en producción

- Producción rechaza cualquier alta pública desde la página o la API, incluso si el entorno conserva `ALLOW_SIGNUP=true`.
- La pantalla de login ya no ofrece crear cuentas; el acceso directo a /register informa que el registro está cerrado.
- El propietario puede seguir creando cuentas de equipo desde Configuración.

## 1.10.39 — Saludo antes de la respuesta comercial

- Cuando el cliente saluda y enseguida pregunta por una plataforma, el agente reconoce el saludo y contesta la consulta con información aprobada en un solo mensaje natural.
- La regla llega también a los perfiles comerciales guardados para que no haya que volver a configurarlos.

## 1.10.38 — Códigos para móvil y acceso rápido a soporte

- El módulo de Códigos se desplaza dentro de la pantalla móvil, apila solicitud y resultado y evita que textos o tarjetas se salgan del ancho disponible.
- El encabezado de cada chat tiene un botón Soporte junto a Venta; al usarlo pausa la IA y deja la conversación marcada para atención humana.

## 1.10.37 — Barra lateral contraíble

- La navegación de escritorio se puede reducir a una columna de iconos y volver a expandir.
- La preferencia queda guardada en el navegador; el menú móvil mantiene su diseño completo.

## 1.10.36 — Salir de una conversación con doble Escape

- Al pulsar `Esc` dos veces seguidas en una conversación, vuelve a la lista de la Bandeja sin cambiar de página.
- Los menús y diálogos conservan su manejo de `Esc`; el borrador del mensaje queda guardado al salir.

## 1.10.35 — Priorizar soporte y atención manual a revendedores

- Frases como «se salió Disney otra vez», «se volvió a salir» y «me sacó de Netflix» se derivan al dueño sin mandar precios ni respuestas rápidas de venta.
- La detección de soporte se ejecuta antes del reconocimiento de plataformas.
- Los contactos marcados como Revendedor quedan fuera de la atención automática aunque la IA esté activa en el chat.

## 1.10.34 — Reconocer errores al escribir Netflix

- La respuesta del cliente «Neflix» y otros errores frecuentes se reconocen como Netflix y activan su respuesta rápida guardada.
- Los problemas de acceso siguen teniendo prioridad; no se confunden con intención de compra aunque mencionen Netflix.

## 1.10.33 — Recuperar sesiones de WhatsApp Web tras fallos del navegador

- El CRM comprueba las sesiones activas y vuelve a conectar automáticamente si Chromium o la pestaña de WhatsApp Web se cierran.
- Las comprobaciones iniciales de chats, grupos y fotos se procesan de una en una para reducir picos de memoria al iniciar varias líneas.
- Si WhatsApp informa cierre de sesión o requiere volver a vincular, la reconexión automática se detiene y la interfaz conserva el estado que requiere QR.

## 1.10.32 — Corregir intención de compra y respuestas por plataforma

- Los problemas de acceso a una cuenta ya no disparan precios ni ofertas; quedan en silencio y pasan a atención humana.
- El agente recibe y utiliza las respuestas rápidas específicas de Disney, Prime Video y las demás plataformas del catálogo.
- Las confirmaciones breves como «dale» avanzan al proceso y las solicitudes de Nequi/Daviplata usan las respuestas de pago configuradas tras cualquier plataforma.

## 1.10.31 — Evitar etiquetas de cliente duplicadas en Google Contacts

- La base ya mantiene único cada consecutivo de cliente. Ahora las restauraciones del nombre original para contactos personales excluidos también quedan persistidas y se reintentan después de reinicios, para que un número liberado no siga apareciendo en Google bajo el contacto anterior.

## 1.10.30 — Detectar intención de pago por Daviplata

- Después de explicar el proceso, reconoce frases como «te voy a pagar por Daviplata» y envía el atajo `/pago` guardado; luego pasa la conversación al dueño.
- Las confirmaciones de pago completado siguen pasando al dueño sin mandar otra vez los datos de pago.

## 1.10.29 — Atender correcciones y habilitar todas las líneas

- Una respuesta de plataforma que no se reconoce queda en espera de una corrección; las plataformas distintas conocidas siguen pasando a atención humana.
- La automatización se habilita para chats individuales de WhatsApp en todas las líneas; los grupos y otros canales permanecen excluidos.
- La lista de prueba queda separada y solo se usa para el comando `/reset`.

## 1.10.28 — Flujo comercial con respuestas rápidas

- El agente comercial usa los atajos guardados `/netflix`, `/proceso`, `/pago` y `/nequi` como respuestas directas, sin llamar al modelo.
- Tras un saludo con enlace de Marketplace pregunta una sola vez por la plataforma. Netflix inicia el flujo; otras plataformas y mensajes fuera de secuencia quedan en silencio y pasan al dueño.
- Tras enviar los datos de pago, la IA pausa el chat para que el dueño revise el pago. El piloto conserva su lista de teléfonos autorizados.

## 1.10.27 — Agente externo para pruebas con Claude

- Instalación opcional de Nea 2.0.2 en la VPS con almacenamiento propio y red
  interna, llave de servicio generada en el servidor y piloto restringido.
- El proxy Claude admite herramientas del agente, sus resultados e imágenes;
  permite completar el ciclo de ficha/escalado sin perder llamadas sin texto.
- Guía para correr el Laboratorio y encender la atención solo para la prueba.
- El juez tolera sugerencias opcionales nulas de Claude y distingue una
  respuesta inventada de un escalado correcto por falta de conocimiento.
- Importador privado de la guía comercial del dueño y casos de Laboratorio
  para plataformas, modalidades, pago y novedades sin reglas aprobadas.
- Sin catálogo aprobado independiente, el piloto saluda una vez y pasa las
  consultas al dueño; no deja la disponibilidad a la interpretación del modelo.

## 1.10.26 — Proveedor Claude por MWAPI

- Añade Claude (MWAPI) a Ajustes → IA con el catálogo de modelos indicado, URL fija y selección editable.
- Implementa Anthropic Messages en el servidor para probar y usar Claude; la API key se mantiene cifrada.
- Conserva el contrato Chat Completions del cerebro convirtiendo solicitudes y respuestas de texto.

## 1.10.24 — Acceso rápido a los mensajes recientes

- Añade un botón flotante para bajar al final del chat; aparece al desplazarse hacia arriba y se oculta al llegar a los mensajes más recientes.

## 1.10.23 — Envío inmediato de mensajes de WhatsApp

- El envío de texto, ubicaciones y contactos vuelve al CRM al encolarse en WhatsApp; los acuses actualizan el estado del mensaje en segundo plano.
- Reutiliza la identidad de chats ya resueltos y evita consultar de nuevo todos los chats y contactos al enviar.

## 1.10.22 — Envío rápido de adjuntos

- El editor deja de esperar el acuse final de WhatsApp Web al enviar imágenes, videos y documentos; los stickers conservan su confirmación actual.

## 1.10.21 — Resultados y panel de conversación

- Quita Pipeline del menú y redirige su ruta a la Bandeja; las etapas siguen editables en los detalles del chat.
- Permite abrir o cerrar los detalles del chat con el mismo botón.
- Muestra en Resultados ventas e importes confirmados por Streaming Box, además de una gráfica comparativa por el rango elegido.
- Cuenta como prospecto solo el primer mensaje entrante de un número individual nuevo desde el 24 de octubre de 2026.
- Retira el bloque de ventanas por cerrar, mensajes y conversaciones caídas.
- Registra importes de pedidos nuevos en MariaDB sin guardar credenciales de las cuentas vendidas.

## 1.10.20 — Reanudar WhatsApp tras el despliegue

- Recupera al arrancar las sesiones QR con conexión automática habilitada, sin esperar a que alguien abra una pantalla del CRM.
- Comparte la reanudación con las navegaciones para evitar iniciar dos veces una sesión y mantiene desconectadas las cuentas apagadas manualmente.
- Permite recibir mensajes y ejecutar el saludo de Marketplace después de un reinicio con el navegador cerrado.

## 1.10.19 — Saludo inicial efectivo para Marketplace

- Envía el saludo guardado ante una primera consulta genérica con enlace de Facebook Marketplace, incluso sin un agente de IA conectado.
- Conserva una intención única por conversación, respeta pausas y la línea de origen, y omite conversaciones respondidas e importaciones históricas.
- Reintenta únicamente desconexiones previas al envío; los resultados inciertos quedan para revisión y no se repiten automáticamente.
- Muestra en Agente el texto del saludo y el estado de esta automatización, activada con `MARKETPLACE_GREETING=on`.

## 1.10.18 — Navegación más rápida

- El menú consulta solo el total de no leídos, sin descargar todas las conversaciones por cada evento.
- Comparte una sola conexión de eventos entre las secciones abiertas en la misma pestaña.
- Reutiliza sesión y marca dentro de cada render, consulta datos independientes en paralelo y reanuda WhatsApp después de servir la pantalla.
- Muestra el estado de carga de cada sección conservando el menú disponible.
- Conserva durante un minuto copias de Bandeja, Contactos y Pipeline dentro de la sesión para mostrarlas al volver, y las actualiza en segundo plano.
- Contactos carga y pagina sin la espera reservada para escribir en el buscador.
- Bandeja dibuja los chats por bloques al desplazarse y mantiene la búsqueda sobre todas las conversaciones.
- Evita incluir configuración del servidor en el importador de contactos del navegador.

## 1.10.17 — Saludo para enlaces de Marketplace

- El agente comercial trata los enlaces de Facebook Marketplace como contexto
  del anuncio y no como una plataforma elegida.
- Ante un primer mensaje de disponibilidad, usa el saludo configurado y pregunta
  qué plataforma o producto busca. La regla también se aplica a perfiles
  comerciales ya guardados.

## 1.10.16 — Módulo de códigos de acceso

- Añade Códigos al menú de trabajo junto a Ventas, disponible para propietarios y administradores.
- Permite consultar códigos de ChatGPT, Spotify, Netflix, Prime Video, Disney+ y YouTube con el ID de suscripción.
- Incluye acciones de Netflix para inicio, aprobación y acceso temporal; muestra códigos y enlaces de aprobación con opción para copiarlos.
- Reutiliza la sesión administrativa segura de Streaming Box y no persiste los códigos en el CRM.

## 1.10.15 — Paginación de recordatorios

- Añade selección de 10, 20 o 30 recordatorios por página para la fecha elegida.
- Incluye navegación anterior/siguiente y conserva el calendario al cambiar de página.

## 1.10.14 — Paginación y orden de Contactos

- Añade páginas de 10, 20 o 30 contactos con navegación anterior/siguiente.
- Mueve la búsqueda y los filtros encima del listado y permite ordenar por
  consecutivo de cliente/revendedor o por nombre.
- La API calcula el total después de aplicar los filtros y pagina desde la base
  de datos, incluyendo todos los contactos y archivados cuando se solicitan.

## 1.10.13 — Acciones de mensaje contextuales y borrado para todos

- Muestra las acciones del mensaje solo al tocarlo en móvil o hacer clic derecho
  en escritorio; se ocultan al tocar fuera.
- Permite a administradores de grupos borrar para todos mensajes de participantes,
  usando las capacidades de revocación que confirma WhatsApp Web.
- Mantiene intacto el chat cuando WhatsApp no autoriza la revocación.

## 1.10.12 — Cerrar vista ampliada al tocar fuera

- Al tocar fuera de una imagen ampliada, se cierra la vista y vuelve el chat.

## 1.10.11 — Calendario de recordatorios de venta

- Añade el calendario mensual para consultar vencimientos, recordatorios programados,
  mensajes enviados y casos que requieren revisión.
- Muestra la conversación de destino y una vista previa idéntica al mensaje automático.

## 1.10.10 — Bandera del país en Contactos

- Muestra la bandera al final del renglón del teléfono del contacto.
- Detecta el país desde el teléfono guardado aunque WhatsApp lo represente con
  un JID numérico (`@c.us` o `@s.whatsapp.net`); no infiere país desde LID.

## 1.10.9 — Actualización de la app Android

- Publica el APK con `versionCode` 6 y la firma existente para permitir actualizar
  instalaciones anteriores compatibles.
- Alinea la versión visible de Android con la versión actual del CRM.

## 1.10.8 — Eliminar mensajes de WhatsApp para todos

- Añade la acción **Eliminar para todos** en mensajes salientes propios de
  WhatsApp Web dentro de las primeras 48 horas.
- Verifica la capacidad real de revocación antes de ejecutar la acción para
  evitar borrar el mensaje solo del dispositivo del negocio.
- Refleja la eliminación en el CRM y sincroniza revocaciones iniciadas desde
  WhatsApp Web; limpia la copia local del adjunto cuando ya no se comparte.

## 1.10.7 — Imágenes dentro de la conversación

- Abre imágenes y stickers en una vista ampliada dentro del CRM, sin crear una
  pestaña nueva.
- Permite cerrar la vista tocando fuera de la imagen o con Escape.

## 1.10.6 — Exclusión rápida de contactos personales

- Guarda la exclusión y libera el consecutivo sin esperar a que Google termine
  una sincronización o restaure el nombre.
- Compacta los consecutivos con actualizaciones por lote y evita asignar un
  número a un contacto que acaba de marcarse como personal.
- Continúa la restauración del nombre y la sincronización de etiquetas en
  segundo plano.

## 1.10.5 — Piloto comercial de WhatsApp limitado por teléfono

- Añade una plantilla de Asistente comercial que responde con el conocimiento
  configurado y escala precios faltantes, pagos, comprobantes y entregas.
- Permite limitar despacho y envío automático del agente a teléfonos de prueba
  con `AGENT_AUTO_REPLY_ALLOWLIST`; los demás chats quedan para atención manual.
- Muestra en Ajustes → Agente a qué números está limitada la prueba.

## 1.10.4 — Búsqueda de contactos compatible con MariaDB

- Corrige la búsqueda por nombre, que fallaba al usar una función SQL no
  disponible en MariaDB.
- Permite buscar teléfonos en el campo de teléfono o en la identidad de
  WhatsApp, y muestra errores de carga en vez de conservar resultados viejos.

## 1.10.3 — Ventas desde el chat, vencimientos y APK

- Al confirmar una venta desde un chat, mueve el contacto a **Cliente** y
  programa un recordatorio de vencimiento por la misma conversación.
- Evita duplicar el recordatorio cuando se reintenta el registro de una venta.
- Añade soporte FCM opcional para notificaciones Android genéricas. Requiere
  vincular Firebase en la VPS y compilar la APK con el mismo proyecto.
- Actualiza la APK con el mismo certificado y un `versionCode` mayor para
  permitir su actualización.

## 1.10.2 — Asignación automática de inventario en ventas por chat

- Asigna al azar una cuenta de inventario y permite reemplazarla al elegir otra.
- Conserva la asignación vigente al actualizar y asigna al azar la siguiente
  cuenta libre después de agregar un producto al pedido.
- La venta sigue esperando la confirmación explícita del operador.

## 1.10.1 — Historial parcial de WhatsApp

- El refresco individual distingue historial completo, parcial, pendiente,
  limitado o desconocido; una solicitud aceptada no se presenta como recuperación total.
- Conserva mensajes disponibles y relee durante una espera acotada para recoger
  entregas tardías. Revisa hasta 500 mensajes sin alterar la carga inicial de 80.
- Omite avisos de sistema al importar y oculta burbujas vacías antiguas sin borrar datos.
- Documenta el límite observado en la sesión vinculada del chat reportado.

## 1.10.0 — Sincronización ágil, actualización de chat y biblioteca de stickers

- Agrupa refrescos por SSE, evita consultas simultáneas y carga solo las
  conversaciones modificadas; reconectar conserva la reconciliación completa.
- Abre los últimos 80 mensajes y permite cargar anteriores conservando posición.
- Añade «Actualizar chat» por la línea de la conversación, sin sincronizar las demás.
- La revisión de historial descarta duplicados por lotes y prioriza no leídos;
  elimina una espera fija de 2,5 segundos para mensajes enviados desde el celular.
- Limita descargas simultáneas, da prioridad a archivos abiertos y actualiza la
  burbuja cuando termina la descarga. Los fallos permiten reintentar.
- Añade biblioteca visual de stickers importados de chats, sin duplicados en el
  selector, envío nativo, transparencia y soporte de WebP animado hasta 500 KB.
- Actualiza Next.js, Sharp, Drizzle, Zod y herramientas afectadas por avisos de
  seguridad; fija Node 22.23.4 y deshabilita el instalador ZIP de Chromium.
- Permite TLS con verificación de identidad para la base externa, también en
  migraciones y herramientas, mediante `ssl-mode=VERIFY_IDENTITY`.
- Documenta mediciones, avisos residuales y evaluación de Go y de retención del
  historial en `docs/analisis-rendimiento-seguridad-2026-10-24.md`.

## 1.9.4 — Guardado de contactos en MariaDB

- Corrige la búsqueda de contactos por teléfono en MariaDB, que provocaba un
  error SQL al consultar números.
- El cuadro de edición muestra «Guardando…» mientras espera al servidor y
  presenta el motivo si no pudo guardar.

## 1.9.3 — Excluir contactos personales de Google

- Permite marcar contactos personales para que no se copien a Google ni al CSV,
  y para que no consuman consecutivos de cliente o revendedor.
- Libera y compacta consecutivos al excluir; al volver a incluir, solo asigna
  número después de confirmar la sincronización.
- Si el contacto ya se copió, restaura el nombre original disponible en el CRM
  y retira los campos agregados por Strbx CRM sin borrar la persona de Google.

## 1.9.2 — Sesión persistente en Android

- Añade al inicio de sesión la opción «Mantener sesión iniciada»; la sesión
  recordada dura hasta 30 días sin actividad y se renueva mientras se usa.
- La APK confirma las cookies de autenticación en almacenamiento al pasar a
  segundo plano. La contraseña nunca se guarda en el dispositivo.

## 1.9.1 — Borradores por conversación

- Conserva el texto sin enviar de cada chat al cambiar de conversación y lo
  restaura al volver, sin enviarlo.
- Mantiene los borradores solo en memoria mientras la Bandeja está abierta.

## 1.9.0 — Citas y edición de mensajes de WhatsApp Web

- Permite responder citando mensajes de texto y multimedia desde la Bandeja;
  conserva el contexto citado en el CRM y permite volver al mensaje original.
- Permite editar textos salientes propios dentro del plazo que autoriza
  WhatsApp y refleja las ediciones realizadas desde el teléfono enlazado.
- Añade persistencia de contexto citado y ediciones, con actualización en vivo
  del hilo.

## 1.8.2 — Reanudación de Google Contacts

- Revisa la cola pronto mientras queden contactos pendientes y programa los
  reintentos usando su fecha guardada; un fallo transitorio ya no detiene la
  sincronización hasta la revisión horaria siguiente.
- Conserva el chequeo automático cada hora cuando no hay pendientes ni errores.

## 1.8.0 — Ventas de Streaming Box desde el CRM

- Añade la sección Ventas para que propietarios y administradores consulten el
  catálogo y las ventas de Streaming Box desde el CRM.
- Requiere activar `STREAMING_BOX_SALES=on` y autenticar por separado una cuenta
  administradora de Streaming Box; cada venta requiere confirmación explícita.

## 1.7.0 — Sincronización manual del historial de WhatsApp

- Añade un control en la Bandeja para revisar los últimos 20 mensajes de cada
  chat de las sesiones QR conectadas y mostrar el avance.
- Importa mensajes faltantes de forma idempotente, sin reproducir sonidos,
  disparar el agente ni cambiar el estado de leído de WhatsApp.
- Actualiza la Bandeja y el hilo abierto al finalizar.

## 1.6.3 — Ritmo seguro para Google Contacts

- Limita el ritmo de escrituras a Google y detiene la tanda ante límites
  temporales o fallos del servicio para evitar saturar la API.
- Conserva el reintento automático y compacta los consecutivos tras recuperarse
  Google, sin renumerar mientras haya errores temporales pendientes.

## 1.6.2 — Consecutivos y sincronización automática

- Asigna el consecutivo de cliente o revendedor solo después de confirmar su
  sincronización con Google Contacts.
- Libera los números de contactos omitidos o fallidos y recompacta los
  consecutivos de los contactos sincronizados; grupos quedan fuera.
- Ejecuta la sincronización automáticamente cada hora y procesa todas las
  tandas pendientes en esa revisión.
- No requiere migración de esquema.

## 1.6.1 — Sincronización con Google Contacts

- Corrige el parámetro HTTP `sources` al consultar People API. El nombre literal
  `sources[]` hacía que Google rechazara la lectura con `INVALID_ARGUMENT` e
  impedía sincronizar los contactos.
- Regresión cubierta en la paginación: cada página solicita únicamente contactos
  usando el parámetro aceptado por Google.
- Conserva el identificador del origen `CONTACT` junto a su `etag` al actualizar:
  Google necesita ambos para comprobar la versión del contacto existente.
- Carril exento: corrección de compatibilidad del adaptador existente, sin cambios
  de esquema ni de contratos publicados.

## 1.6.0 — Adaptación para StreamingBox

- Repositorio, insignias y documentación dirigidos a
  [StreamingBox/CrmStrbx](https://github.com/StreamingBox/CrmStrbx).
- MariaDB/MySQL como base relacional, esquema Drizzle y migrador para importar
  registros existentes desde PostgreSQL.
- Conexión de varias sesiones de WhatsApp Web por QR, con su propia sesión
  persistente y respuestas por la misma cuenta que recibió la conversación.
- Persistencia de la VPS organizada bajo /opt/strbx y /srv/strbx, con Caddy
  compartido para alojar varios sitios.
- Instrucciones propias de desarrollo, despliegue y operación; se retiraron
  guías, imágenes y configuración local que no forman parte de Strbx CRM.

## Verificación

El workflow de GitHub Actions ejecuta typecheck, lint, pruebas, build y
construcción de la imagen. Los tags vX.Y.Z publican la imagen en
ghcr.io/streamingbox/crmstrbx.

Para actualizar una VPS, sigue [deploy/vps/README.md](deploy/vps/README.md).
