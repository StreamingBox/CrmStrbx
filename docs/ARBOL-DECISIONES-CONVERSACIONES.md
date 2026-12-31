# Árbol de decisiones para conversaciones

Este es el registro canónico de las reglas que determinan cuándo el agente
comercial responde, qué respuesta rápida usa y cuándo deja el chat para atención
manual. Debe mantenerse junto con el código según la instrucción obligatoria de
[`AGENTS.md`](../AGENTS.md).

**Estado:** candidato CRM `1.11.39` / Irene `2.0.2-strbx-commercial.27` (2026-12-30).
**Última actualización:** 2026-12-30
**Alcance:** conversaciones individuales de WhatsApp en todas las líneas
conectadas, cuando el agente comercial está habilitado.
El aviso manual «No disponible» es independiente de ese interruptor: no consulta
al agente y no cambia su configuración.

### Confirmación flexible y estado visible del código Netflix — CRM 1.11.39 / Irene 2.0.2-strbx-commercial.27

- Disparador: el chat individual recibió la guía completa de Netflix enviada por el CRM en los últimos 30 minutos; luego el último mensaje del cliente dice «CÓDIGO» o confirma brevemente esa guía, por ejemplo «sí», «ok», «dale», «listo», «ya», «hecho», «perfecto», «de una», «ya lo solicité» o «ya envié el correo».
- Acción: Irene llama la herramienta de códigos sin enviar otra respuesta. El CRM conserva todas las validaciones existentes: una suscripción Netflix vigente sin ambigüedad, línea elegible, control de la guía, candado de 30 días por pedido, solicitud única y entrega por el chat/línea de origen.
- Límites: un «sí» u otra afirmación fuera de la guía no solicita un código. No se interpreta como confirmación una consulta, rechazo, agradecimiento suelto, mensaje ambiguo, soporte ni una mención de código. No aplica a otras plataformas, guías manuales, grupos ni sincronización histórica.
- Estado para el operador: el panel de IA muestra en vivo «consultando» mientras el CRM consulta Streaming Box, «enviado» solo después de que WhatsApp confirme el envío, o «requiere revisión» si falla. Si sigue consultando más de dos minutos, indica que el envío no está confirmado. Nunca presenta el valor del código en ese estado.
- Fallo: el CRM guarda silencio frente al cliente, mantiene el bloqueo de reintento y marca el chat para revisión; no promete entrega antes de confirmarla.

Evidencia: solicitud del propietario del 2026-12-30.

### No responder con el modelo abierto si falta el árbol — candidato CRM 1.11.8 / Irene 2.0.2-strbx-commercial.27

- Disparador: el perfil tiene rol comercial, pero no contiene el bloque único del árbol de decisiones.
- Acción: no se inicia generación abierta ni se envía texto al cliente; Irene deja el turno en silencio y ejecuta el handoff interno.
- Alcance: se conserva para otros roles el comportamiento existente. El CRM mantiene su bloqueo independiente de mensajes que anuncian escalado o prometen revisión del dueño.

Evidencia: revisión de cierre del release 1.11.7, 2026-12-13.

### Respuestas estrictamente dentro del árbol — CRM 1.11.7 / Irene 2.0.2-strbx-commercial.26

- Disparador: cualquier turno de una conversación comercial atendida por Irene.
- Acción: responde con la rama del árbol y las respuestas rápidas/datos aprobados. En una pregunta informativa permitida, responde solo con el dato explícito de la guía y ciñéndose a lo preguntado.
- Límites: no añade ejemplos, plataformas sugeridas, explicaciones, frases de seguimiento ni preguntas que el árbol no autorice. Las preguntas aclaratorias se generan desde ramas deterministas y solo pueden enumerar opciones que el cliente haya mencionado. Si el cliente dice «de fútbol» sin nombrar plataforma, Irene no infiere Disney/ESPN ni otra oferta.
- Silencio/escalado: si no hay una rama o dato aprobado aplicable, guarda silencio y ejecuta el handoff interno; nunca dice que dejó una nota, que el dueño revisará el caso ni que alguien contactará al cliente. La configuración de saludo no se completa con texto inventado si está vacía.
- Barreras: el agente bloquea antes del envío las plataformas no solicitadas, preguntas improvisadas y anuncios indirectos de revisión; la API del CRM también retiene promesas de dejar el caso anotado para revisión del dueño y asigna el chat a atención humana.

Evidencia: ejemplos reportados por el propietario el 2026-12-13.

### Confirmar disponibilidad de Spotify — CRM 1.11.5 / Irene 2.0.2-strbx-commercial.25

- Disparador: la persona pregunta si hay, tienen o manejan cuentas de Spotify; se reconocen variantes como «Spoty».
- Acción: solo con stock vigente, tarifa y respuesta rápida aprobadas, Irene contesta con un «Sí.» y después usa la respuesta rápida configurada, conservando su contenido.
- Límite: el producto aprobado sigue siendo de un mes. No inventa ni agrega ofertas, precios o duraciones de varios meses.
- Silencio/escalado: si no se confirma stock, tarifa o una plantilla única, no promete disponibilidad; guarda silencio y pasa el chat al dueño.

### Dudas de garantía y retractaciones comerciales — CRM 1.11.3 / Irene 2.0.2-strbx-commercial.24

- Disparador: el cliente cuestiona o pregunta por la garantía durante una venta, o Irene intenta retractarse de un precio, garantía o condición comercial y decir que no puede confirmarlo.
- Acción: el agente no redacta ni envía una confirmación improvisada. La regla determinista deja el mensaje sin respuesta y ejecuta handoff en ese mismo turno. Si el modelo produce una retractación, Irene la retiene antes del envío y la API del CRM funciona como segunda barrera: pausa la IA, registra atención humana con motivo `unconfirmed_offer` y no guarda ese texto en el chat.
- Silencio obligatorio: no explicar la duda, no corregir el precio o la garantía frente al cliente, no mandar después el proceso de compra y no volver a afirmar la garantía. El dueño retoma la conversación desde el CRM.
- Alcance: un mensaje de oferta aprobado puede conservar las condiciones que ya tiene configuradas. Si luego el cliente las cuestiona, la conversación pasa al dueño. No se habilita una afirmación del modelo solo por aparecer en el documento de procedimiento.

Evidencia: incidente reportado por el propietario el 2026-12-12.

### Identidad Irene y escalado silencioso — CRM 1.11.1 / agente 2.0.2-strbx-commercial.22

- El agente comercial se presenta como **Irene**. Este nombre identifica la persona del agente; el proveedor y modelo de lenguaje siguen siendo los configurados en Ajustes → IA.
- Disparador: soporte, pago que requiere revisión, comprobante, entrega/credenciales, falta de stock o información aprobada, solicitud explícita de atención humana u otro caso que las reglas existentes deban escalar.
- Acción: Irene ejecuta la herramienta interna de handoff. El CRM pausa la IA en ese chat y muestra el pendiente al equipo. No envía texto explicando la transferencia.
- Silencio obligatorio: no decir «te paso/pasaré con el dueño/el equipo/una persona», «alguien te contactará», «lo vamos a revisar» ni prometer seguimiento o tiempo. Cuando la regla comercial permite responder con una plantilla de proceso o pago, el CRM envía el cuerpo de la respuesta rápida aprobada y ejecuta el handoff si corresponde. Los atajos `/proceso`, `/pago` y `/nequi` son internos y nunca se envían como texto.
- Seguridad adicional: antes del envío, el servicio del agente retiene frases de handoff y atajos internos escritos como texto. El endpoint del CRM vuelve a bloquear anuncios de escalado, no persiste el mensaje, pausa la IA y marca atención humana. Los enlaces legítimos se conservan.
- Evidencia: análisis de los últimos 30 días encontró 5 anuncios de escalado dentro de 794 respuestas de IA; no se autorizó enviar esas promesas al cliente.

Evidencia: solicitud del propietario y revisión de conversaciones del 2026-12-12.

### Fiabilidad de turnos y continuidad con atención humana — candidato CRM 1.11.0 / agente 2.0.2-strbx-commercial.21

- Después de que el cerebro acepta un turno, el CRM espera 10 minutos y comprueba si existe una respuesta enviada por ese despacho. Solo reintenta si el mensaje sigue siendo el más reciente, no hay una respuesta humana, no existe otro despacho y la IA continúa elegible.
- Un turno sin respuesta se reevalúa como `watchdogRetry`; no usa `replay`, que queda reservado para la acción manual del operador. Se intenta hasta dos veces; luego el CRM pausa la IA, registra `sin_respuesta` y publica un aviso visible. Si la ventana del canal ya está cerrada, el motivo pasa a `ventana`.
- No se persigue al cliente si su último mensaje es un agradecimiento o confirmación breve y la respuesta anterior del agente no dejó una pregunta pendiente. Una respuesta enviada, un nuevo entrante, una intervención humana, una pausa o un despacho más reciente cancelan la revisión anterior.
- El contexto del turno incorpora hasta ocho mensajes recientes de operador/equipo enviados después de la última respuesta real del agente, con redacción de datos sensibles. No incluye recordatorios automáticos ni plantillas. Estas automatizaciones tampoco sirven como evidencia de respuesta humana en el aprendizaje.
- La agrupación normal se conserva; los saludos, textos de hasta tres palabras, enlaces de Marketplace y adjuntos pueden esperar hasta el valor largo configurado (por defecto, 8 segundos).

Evidencia: comportamiento aprobado por el propietario para CRM 1.11.0.

### Recordatorios agrupados por conversación — CRM 1.10.148

- Disparador: hay dos o más recordatorios automáticos pendientes, vigentes y listos para enviar del mismo chat individual de WhatsApp y de la misma línea de origen. Incluye filas históricas que sigan pendientes; no requiere migrar la base.
- Acción: validar cada pedido por separado con Streaming Box y enviar un solo mensaje enumerando las plataformas y fechas de vencimiento. Plataforma y fecha se resaltan con negrilla de WhatsApp. Todas las filas incluidas registran el mismo envío.
- Si Streaming Box confirma que un pedido ya no está activo, ese recordatorio se omite y se informa únicamente de los activos. Si alguna consulta falla o no se puede confirmar, no se manda un mensaje incompleto: las cuentas aún no resueltas quedan para revisión. Se conservan exclusiones, validación de línea y las reglas de entrega existentes.
- Alcance: misma conversación y línea para conservar el chat de destino. No se juntan chats separados aunque pertenezcan al mismo contacto. Los recordatorios ya enviados no se pueden combinar retroactivamente.

Evidencia: solicitud del propietario del 2026-12-10.

## Línea WhatsApp sin Chromium en operación normal — CRM 1.11.37

### +57 324 776 0836

- Disparador: mensaje recibido por la sesión Rust de esta línea, individual o de grupo, con texto o archivo compatible.
- Acción: guardar el evento en la Bandeja y aplicar las automatizaciones habilitadas para la conversación. Las respuestas, recordatorios y acciones manuales salen por la misma línea. Se admiten archivos de hasta 16 MiB, ubicaciones, contactos, stickers, reacciones, lectura y respuestas citadas.
- Control de conexión: iniciar la sesión persistente automáticamente al levantar el contenedor. Si WhatsApp exige volver a vincular, mostrar el QR y esperar al administrador; no borrar el estado ni afectar otras líneas.
- Controles: conservar pausa de contacto/chat, handoff, estado global de Irene, límites, exclusiones y reglas comerciales. Los grupos se guardan y se pueden atender manualmente; no se despacha al agente en grupos. Un mensaje que no se puede guardar no se confirma como recibido por el CRM.

La limitación de línea individual y texto de la prueba inicial quedó retirada. Se conserva el identificador interno existente para no separar conversaciones, ventas ni recordatorios históricos.

## Reglas históricas de la primera prueba sin Chromium

### Línea sin Chromium +57 324 776 0836 — candidato CRM 1.10.140

- Disparador: mensaje individual de texto recibido en la sesión Rust asociada a +57 324 776 0836.
- Acción: ingresar una vez a la Bandeja y ejecutar el mismo flujo configurado para el resto de líneas: soporte, ausencia, códigos, saludo de Marketplace y despacho al agente. Todo envío conserva la línea de origen; los recordatorios siguen su programación, validan el pedido activo por API y solo se reactivan automáticamente si son futuros y la sesión Rust confirma el mismo número.
- Controles y silencio: conservar la pausa del contacto/chat, el handoff humano, el estado global del agente, las exclusiones comerciales, la disponibilidad y el resto de reglas canónicas. Si falta stock/información aprobada, hay una pausa o la sesión no confirma la línea, no enviar una respuesta comercial; dejar el chat para atención humana/revisión. No iniciar chats ni enviar a grupos.
- Desde 1.10.140, recibe imágenes, audios, videos, documentos y stickers individuales hasta 16 MiB. Los archivos descargados se entregan al agente con sus controles habituales. Los que superen el límite quedan visibles para revisión humana sin disparar una respuesta automática. Los grupos siguen fuera del piloto.
- Compatibilidad: los chats que el modo manual anterior apagó se reactivan al siguiente mensaje entrante si no tienen handoff, pausa del contacto ni una pausa explícita por chat como último control registrado. Los cambios globales del agente no se confunden con una pausa individual. Una pausa/handoff explícitos nunca se revierten.

Evidencia: solicitud del propietario del 2026-12-09.

## Orden de decisión

### CapCut Pro (1 Dispositivo) sin recordatorio — CRM 1.10.136

- Las ventas de **CapCut Pro - (1 Dispositivo)** no generan recordatorio automático de renovación. La regla reconoce variaciones de mayúsculas, acentos, espacios y signos del mismo nombre comercial; otras variantes de CapCut no se excluyen.
- Los recordatorios existentes pendientes o en revisión se marcan omitidos antes de seleccionar el siguiente envío. La comprobación previa al envío también bloquea el mensaje si el trabajador ya había tomado la fila.
- Se conserva el historial de ventas y recordatorios; no cambia la renovación manual ni se envían avisos al cliente.

Evidencia: solicitud del propietario del 2026-12-07.

### Comprensión segura y aviso de escalado — candidato CRM 1.10.134 / agente 2.0.2-strbx-commercial.20

- El agente usa el modelo para contestar preguntas informativas cuando la guía o
  el conocimiento aprobado contienen explícitamente la respuesta. Interpreta la
  ráfaga completa, sinónimos y errores de escritura; no se escala solo por una
  frase distinta.
- Si el cliente presenta alternativas incompatibles, se hace una sola pregunta
  neutral y no se cotiza hasta que elija. Después de una oferta, «¿me la
  activas?» cuenta como aceptación y lleva a `/proceso`.
- Las negaciones de pago, las solicitudes ambiguas de cuenta/número y las
  preguntas personales de una cuenta se dejan en silencio y se escalan; no se
  mandan datos de pago ni credenciales por inferencia. Preguntas generales como
  «¿cuántas pantallas ofrecen?» continúan al modelo si la guía las puede cubrir.
- Ofertas, precios, stock, pagos, renovaciones, soporte de cuenta, comprobantes,
  credenciales y entregas mantienen las ramas deterministas y sus límites. Sin
  stock o dato comercial aprobado, se guarda silencio y se escala; nunca se
  avisa al cliente que revisaremos o que lo atenderán personalmente.
- Las imágenes pueden apoyar respuestas informativas. No se transcriben claves,
  OTP, códigos, correos privados ni datos bancarios; comprobantes, credenciales
  y problemas de cuentas existentes se escalan sin describirlos al cliente.
- Todo nuevo handoff automático o de soporte/renovación publica un aviso de
  Bandeja con causa de catálogo cerrado, sonido distinto y acceso al chat. El
  sonido respeta el control existente. El registro conserva solo la causa, no el
  texto ni el adjunto.

Evidencia: solicitudes del propietario del 2026-12-03 y 2026-12-04.

### Productos sin recordatorio de renovación — CRM 1.10.133

- No se programan ni envían recordatorios para **ChatGPT Cuenta Personal - Sin
  garantía**, **YouTube Music** ni **YouTube Premium** (incluye el plan de tres
  meses). Se conserva la exclusión previa de Paramount y de las suscripciones
  bloqueadas por ID.
- Las ventas ya registradas mantienen su historial, pero el recordatorio queda
  omitido; las filas pendientes o en revisión se marcan omitidas antes del
  siguiente envío. El worker vuelve a comprobar la exclusión justo antes de
  enviar para cubrir una carrera con una venta nueva.
- La regla solo desactiva el recordatorio automático. No oculta compras ni cambia
  otras plataformas o la API manual de renovaciones.

Evidencia: solicitud del propietario del 2026-12-03.

### Validación externa de pedidos en recordatorios — CRM 1.10.132

- Antes de enviar cada recordatorio, el CRM consulta el historial administrativo
  de Streaming Box y exige que coincidan el pedido, su código y la suscripción,
  y que la API confirme el estado `active`.
- Si la API confirma que no existe o está `expired`, `cancelled` o `pending`, el
  recordatorio queda omitido y no se envía ningún mensaje al cliente. Resultados
  ambiguos, credenciales inválidas, fallos de red o respuestas inválidas tampoco
  envían; quedan en revisión para que el operador confirme el estado.
- El dashboard Resultados cuenta por fecha programada los recordatorios omitidos
  por pedido no disponible. La comprobación es de solo lectura y usa la
  credencial administrativa cifrada ya configurada en Códigos; no solicita ni
  envía códigos.

Evidencia: solicitud del propietario del 2026-12-02.

### Revisión del 19 de noviembre — CRM 1.10.113 / agente 2.0.2-strbx-commercial.18

- No se envía una guía separada desde el panel de códigos. Al salir desde el CRM el mensaje completo de pasos Netflix usado por el negocio, se autoriza una consulta de código para ese chat durante 30 minutos.
- Solo el mensaje exacto **CÓDIGO** del cliente activa la consulta, y Streaming Box recibe la acción Netflix **Temporal**. La guía se consume una vez; se requiere una sola suscripción Netflix vigente. Se conserva el límite de una solicitud automática por pedido cada 30 días.
- La autorización se liga al chat, mensaje guía, pedido, suscripción, línea y versión de control. No aplica a códigos manuales, otras plataformas, grupos ni sincronización histórica. Si cambian los controles, vence la guía o hay un error, no se reintenta y el caso queda para revisión.

### Revisión del 18 de noviembre — CRM 1.10.112 / agente 2.0.2-strbx-commercial.18

- Las consultas explícitas de renovación se separan del soporte técnico y de las ventas nuevas. Se mantienen en atención humana y Pendientes muestra los datos del pedido anterior si el historial del chat permite identificarlo. Si hay varios pedidos vigentes posibles o falta evidencia, el operador confirma el pedido.
- El agente registra `stock_unconfirmed` cuando el stock impide cotizar un producto configurado. El CRM muestra el motivo al equipo y registra también las solicitudes directas de soporte y renovación. El cliente no recibe avisos internos ni tarifas con stock sin confirmar.

### Código de verificación de Netflix — CRM 1.10.108 / agente 2.0.2-strbx-commercial.17

- El agente solo intenta la automatización en chats individuales de WhatsApp cuando está habilitada en Códigos y el último mensaje del cliente es exactamente **CÓDIGO** (se admite puntuación final). La API del CRM comprueba también que un mensaje saliente anterior del mismo chat le haya pedido que escriba esa palabra; frases que solo mencionan código, «sí», «dale» o «ya» no disparan una consulta.
- El CRM resuelve exactamente una suscripción Netflix vigente asociada a esa conversación. Grupos, revendedores, contactos excluidos, pruebas, ausencia y líneas suspendidas o manuales no consultan el proveedor. Los chats con IA pausada solo pueden usar la autorización puntual descrita arriba.
- Solo se realiza una solicitud por mensaje entrante y únicamente si ese mensaje sigue siendo el más reciente del chat. El CRM aplica un candado atómico de 30 días por pedido, compartido entre chats y suscripciones de la organización. Reserva el pedido antes de consultar Streaming Box; un fallo o resultado incierto también lo bloquea y escala en silencio. El código se envía por la misma conversación y línea; no se devuelve a Nea ni se registra en la tabla de solicitudes. El historial normal del chat conserva el mensaje de entrega, mientras el contexto de Nea lo reemplaza por `[entrega o código oculto]`.
- El límite se aplica solo a la automatización del bot. El operador puede seguir generando códigos desde **Códigos**.
- Si falta configuración, la suscripción es ambigua o la consulta/entrega falla, no se manda al cliente ningún aviso de revisión ni se reintenta automáticamente; el CRM deja la conversación a una persona. Fuera de Netflix, los códigos siguen siendo soporte manual.

Evidencia: aclaración del propietario del 18/11/2026: disparar al recibir «CÓDIGO».

### Confirmación automática de inventario — 1.10.96

- En la VPS, el inventario de ventas se verifica cada minuto. El agente consulta
  esa lectura en cada turno, sin depender del navegador ni de casillas manuales.
- La lectura reutiliza `getSellableInventory` del backend de ventas desplegado:
  cuentas disponibles, plataformas activas, vencimientos en Bogotá y equivalencias.
  Solo transmite producto, modalidad/duración y cantidades; no claves de cuentas.
- Con `COMMERCIAL_STOCK_PATH` configurado, solo habilita la cotización una lectura
  de la misma organización, producto y duración, con menos de 150 segundos.
  Cero unidades, identidad sin correspondencia, archivo inválido o lectura
  caducada producen silencio y escalado. Nunca se usan casillas manuales antiguas
  como respaldo de esta fuente.
- Las tarifas y los textos aprobados siguen saliendo del catálogo del CRM.
  Disney corresponde a Premium; Spotify a su producto de un mes. No se presta
  inventario entre modalidades. YouTube queda sin confirmación hasta disponer
  de una correspondencia inequívoca. El operador ve cantidades y hora verificadas.
- La sincronización no envía mensajes, no vende y no reactiva en bloque chats
  intervenidos por el operador, de soporte, revendedores o contactos excluidos.

### Stock antes de cotizar — 1.10.92

- El agente solo puede cotizar una plataforma, incluirla en catálogo o calcular
  un combo/cantidad cuando esté activa, tenga respuesta aprobada y su casilla
  **Stock confirmado** esté habilitada en Ajustes → Plataformas y precios, o la
  fuente automática de 1.10.96 confirme unidades disponibles para ese producto.
- Si el cliente pregunta por una plataforma sin stock confirmado —incluido el
  estado desconocido— no se envía tarifa ni combo; el chat se escala al dueño
  para que decida qué ofrecer. No se envía ningún texto al cliente anunciando
  que se revisará disponibilidad o tarifa ni que lo atenderá una persona; el
  operador ve el caso en el CRM. El catálogo general omite productos sin stock
  confirmado; si no queda ninguno, escala la consulta en silencio.
- En instalaciones sin la fuente automática, la confirmación sigue siendo manual:
  se comprueba Inventario de ventas y se marca/desmarca su casilla. Las plataformas
  importadas empiezan sin confirmación. No se infiere disponibilidad del precio
  ni de conversaciones anteriores.

### Disney Estándar no se ofrece — agente 2.0.2-strbx-commercial.16

- «Disney Estándar», «Disney sin ESPN» y variantes equivalentes se dejan en
  silencio y pasan a atención humana. No se cotiza esa modalidad, no se propone
  Premium como sustituto y no se envía al cliente un aviso de revisión.
- La solicitud explícita de Disney Premium y la mención genérica de Disney
  siguen el producto Disney configurado y su respuesta aprobada, que corresponde
  a Premium. La regla de stock confirmado y disponibilidad vigente se mantiene.
- Se reconoce «disnet» como error de escritura de Disney, también al interpretar
  componentes de combos. «Disney o Netflix» se trata como elección pendiente y
  se escala; no se cobra como si el cliente hubiera pedido ambas plataformas.
- «Sí, me la regalas, por favor» cuenta como aceptación únicamente después de
  una cotización de plataforma vigente; entonces se usa `/proceso`, sin
  interpretar que el producto se entrega gratis.
- Una sola pantalla/unidad dentro de un combo se cotiza sumando las tarifas
  confirmadas de cada plataforma. Cantidades múltiples de combos siguen para
  revisión hasta que exista una tarifa aprobada por bundle.
- Al devolver manualmente el control a la IA, el CRM marca el despacho como
  replay. El agente vuelve a evaluar los mensajes pendientes ya leídos sin
  duplicarlos en su historial; los mensajes nuevos de ese turno sí se guardan.

Evidencia: aclaración del propietario del 15/11/2026 y casos del análisis
histórico de ese día. Sin stock o con modalidad ambigua, el escalado sigue
siendo silencioso.

### Disney con ESPN es el producto Disney del catálogo — CRM 1.11.2 / Irene 2.0.2-strbx-commercial.23

- Disparador: el cliente pregunta por «Disney con ESPN», «Disney+ con ESPN» o
  una frase equivalente que vincule ESPN con Disney.
- Acción: se reconoce como el único producto Disney activo del catálogo, no
  como una segunda plataforma ni como un combo. Irene usa la respuesta rápida y
  la tarifa configuradas para Disney; la configuración vigente es $12.000 COP
  por 30 días.
- Silencio/escalado: si Disney no está activo, no tiene stock confirmado o no
  cuenta con una respuesta rápida única, se conserva el escalado silencioso.
  «Disney Estándar» o «Disney sin ESPN» sigue sin ofrecerse ni sustituirse.

Evidencia: aclaración del propietario del 2026-12-12.

### Sin avisos de disponibilidad al cliente — 1.10.94

- Se retira el uso de `/disponibilidad` cuando falta stock confirmado, una tarifa
  válida o una respuesta aprobada. El chat se escala en silencio; el cliente no
  recibe mensajes como «necesitamos revisar la disponibilidad y la tarifa» ni
  «te atenderemos personalmente».
- La misma barrera se aplica a combinaciones sin stock y a duraciones no
  configuradas. El dueño decide y responde desde el CRM.
- La API del bot retiene y escala cualquier respuesta automática con esas frases
  internas antes de llamar al transporte de WhatsApp.

Evidencia: solicitud del propietario del 11 de noviembre de 2026, tras recibir
el aviso de revisión de disponibilidad de Disney.

### Cambios aprobados del 11 de noviembre — 1.10.91

El propietario solicita implementar las recomendaciones de la
[auditoría histórica](analisis-historico-2026-11-11.md). Se aplican estas reglas:

- Un pago realizado o un comprobante se entrega al dueño antes de confianza,
  catálogo, saludo u oferta, incluso si el mensaje mezcla esas intenciones.
  «Ya pagué Netflix, ¿es seguro?» no vuelve al flujo comercial. La validación
  del abono y las entregas siguen siendo acciones del operador.
- `hbomax` se reconoce como HBO/Max, también dentro de combos; se consulta la
  tarifa vigente. Una aplicación no reconocida no se omite de un pedido múltiple.
- El listado de precios y la cotización de cuentas independientes quedan
  condicionados al stock confirmado por la regla 1.10.92. Sin esa confirmación,
  no se entrega tarifa y el caso se escala.
- Las cantidades explícitas de **2–10 cuentas independientes de una plataforma**
  multiplican la tarifa vigente, con desglose unitario/total y duración, solo
  para plataformas con stock confirmado. Repetir la misma cantidad no repite el mensaje;
  confirmar interés lleva a `/proceso` y pedir el medio a `/pago`.
- «Dos pantallas/perfiles» pide distinguir cuentas independientes de usar una
  cuenta en varios dispositivos. «Cuentas independientes» confirma la pregunta;
  un «sí» ambiguo o elegir varios dispositivos pasa al dueño. La compatibilidad
  no se deduce de esta aclaración. Una cantidad fuera de 1–10, fraccionaria,
  aproximada o repartida ambiguamente entre productos requiere revisión.
- Una duración explícita distinta de la tarifa configurada no recibe un precio
  de otra duración: se informa que debe confirmarse y se escala. No se calculan
  tarifas trimestrales ni anuales a partir de la mensual sin una ficha aprobada.
- Preguntas de modalidad, anuncios, contenido, compatibilidad o garantía sin
  información estructurada aprobada quedan al dueño y no reciben un precio como
  sustituto de la respuesta. Los nombres de modalidades configuradas conservan
  sus alias. No se automatizan instrucciones de soporte por esta ampliación.
- Las respuestas aprobadas `/confianza` llegan al agente; no habilitan
  respuestas libres ni nuevas promesas. `/disponibilidad` deja de enviarse al
  cliente cuando hay falta de stock/datos (1.10.94). Los saludos pendientes se
  cancelan ante plataforma, soporte o comprobante específicos ya recibidos.
- El aprendizaje del día anterior selecciona hasta 12 muestras diversas por
  tema y resultado, incluyendo observaciones de consultas sin respuesta humana.
  Estas últimas no acreditan reglas nuevas: una propuesta exige respuesta real
  del dueño y evidencia legible. Se conserva el presupuesto y la aprobación
  individual; no se activan en bloque las propuestas pendientes. Se refuerza la
  depuración de códigos/credenciales y solo viajan fragmentos limitados.

La prioridad de soporte, revendedores, personales, ausencia, líneas pausadas y
control humano no cambia. Esta versión no responde retrospectivamente al
histórico ni modifica precios, garantías o modalidades configuradas.

### Cambios aprobados del 9 de noviembre — 1.10.87

El propietario solicita implementar la revisión del día y confirma **Spotify
a 10.000 COP por 30 días**. Esta autorización incorpora estas reglas:

- Tras oferta/proceso, «a este número», «dónde te mando», «número», «a q #»
  y variantes de destino de pago usan `/pago` una vez. Sin contexto comercial,
  con negación, comprobante o problema de acceso se conserva silencio/handoff.
- Tras oferta, «deme una», «me regalas/reagalas 1», «la quiero» y «me vendes
  una» usan `/proceso`. Pedir un momento o un código no es aceptación de compra.
- Paramount+ admite su sufijo y «Paramoun» como alias. Una segunda plataforma
  desconocida sigue impidiendo una cotización parcial. Disney+ conserva la excepción.
- Pasar de combo a producto individual genera la cotización individual. Repetir
  exactamente la combinación ya ofrecida guarda silencio; tarifas y duración
  salen del catálogo vigente.
- «Es seguro»/«puedo confiar» tras oferta/proceso usa `/confianza`: se describe
  pago, comprobante y validación, sin cifras de clientes ni garantías nuevas.
  Para productos reconocidos sin tarifa/plantilla, se escala al dueño sin enviar
  al cliente un aviso de revisión (regla actualizada en 1.10.94).
- El primer saliente comercial del día de Colombia incluye el saludo de la hora.
  Un aviso de ausencia no cuenta como saludo comercial. No se repite tras un saludo ya enviado.
- El agente recibe hasta 30 mensajes recientes del CRM, incluidas intervenciones
  humanas, sin cuerpos de entregas o códigos. Evalúa la ráfaga pendiente con ese
  contexto; un token de control invalida envío/escalado si cambia el chat.
  Responder manualmente invalida turnos en curso y deja el chat en pausa hasta
  que llegue un nuevo mensaje del cliente; entonces Irene retoma automáticamente
  si la causa fue solo `manual_reply`. El modo manual antiguo sin handoff también
  se recupera al recibir un mensaje. Una pausa explícita más reciente impide esa
  reactivación. No se reproducen mensajes anteriores. Soporte, handoffs de Irene,
  exclusiones, grupos, líneas pausadas y No disponible conservan prioridad. Las
  decisiones y motivos de no despacho se muestran en el chat sin texto sensible.
- Desde Pendientes o al reactivar se puede retomar explícitamente el turno de ese
  chat anterior al regreso, sin contar el aviso de ausencia como respuesta. El
  negocio debe estar disponible y el agente general habilitado. No se reproduce
  la cola automáticamente; grupos, personales, revendedores, exclusiones y líneas
  pausadas conservan prioridad. Soportes/códigos se atienden manualmente.
- Los avisos de sistema se identifican por metadatos de WhatsApp o por una
  identidad de origen auditada y configurada; no por el texto de una persona.
  Se excluyen de bandeja, prospectos y aprendizaje. No se borra su historial.
- Códigos muestra las suscripciones registradas para el chat y exige confirmación
  de ID cuando hay varias. Se distingue ID de suscripción de código del TV. Una
  operación de consulta/entrega por cuenta coordina las pestañas del navegador;
  los límites y autorizaciones del proveedor continúan vigentes.

Evidencia: [revisión del día](analisis-agente-2026-11-09.md).

Las reglas se evalúan en este orden. Una regla anterior tiene prioridad sobre
las posteriores.

### 1. Condiciones generales del CRM

- Desde `1.10.83`, al pulsar **Devolver control a la IA** en un chat pausado o
  escalado, se limpian `handoffAt`/`handoffReason` en esa conversación y se
  encola inmediatamente la ráfaga entrante que continúa sin respuesta. El
  agente recibe esos mensajes como un turno y usa el contexto previo que conserva
  para decidir qué contestar. No se reenvía todo el historial ni turnos ya
  respondidos. Si no hay mensajes pendientes, queda lista para los nuevos. La UI
  muestra cuántos se encolaron o si el interruptor global, el cerebro, la lista
  permitida o el modo No disponible impiden responder. No cambia etiquetas,
  etapas, notas ni el interruptor global. Grupos, revendedores, contactos
  personales/excluidos y líneas suspendidas/manuales mantienen sus restricciones.
  Una nueva solicitud de soporte vuelve a tener prioridad.
- En versiones anteriores, esta acción solo habilitaba mensajes nuevos; esa
  conducta queda reemplazada desde `1.10.83`.

- La revisión del 7 de noviembre sobre mensajes del día 6 incorpora variantes
  de vocabulario en `1.10.81`: «Netflis»/«neflitx» usan el atajo de Netflix;
  «te cancelo al mismo número», «a q número te cancelo» y «al mismo número te
  consigno» usan `/pago` solo tras oferta/proceso, sin pago ya enviado,
  negaciones ni comprobantes. «Ya te cancelé» se deja al dueño; una petición
  de cancelar el servicio no es una compra nueva.
- «No tengo servicio», «no me da inicio al perfil» y «está desactivada» con
  cuenta/plataforma identificada tienen prioridad de soporte y silencio
  comercial. Una compra nueva que solo diga «no tengo Netflix» no es soporte.
  Los precios, plazos, condiciones, descuentos y productos sin ficha aprobada
  no se aprenden del historial. Evidencia y pendientes:
  [validación del 7 de noviembre](analisis-agente-2026-11-07.md).

- Desde `1.10.80`, un texto sin contenido, adjunto ni cita se ignora antes de
  crear un contacto/hilo o activar avisos, ausencia, saludo o despacho al agente.
  Los mensajes interactivos recuperan primero su texto alternativo (`caption`);
  no se confunden con una entrada vacía. Actualizar contenido perdido de un
  mensaje ya guardado solo actualiza las vistas: no vuelve a responder, sumar
  no leídos ni tratarlo como una edición del cliente.

- El 2026-11-07 el propietario solicita y confirma activar IA en los chats de
  WhatsApp 4. Se retiran su ID y teléfono del modo manual y se activa su
  reconexión. El agente global ya estaba encendido. No había despachos pendientes;
  la sesión se verificó autenticada/lista. Aplican las excepciones de soporte,
  atención humana, revendedores y contactos personales. Una restricción futura
  vuelve a tener prioridad.

- El 2026-11-06 el propietario aprueba publicar las mejoras de
  [la revisión del día](analisis-agente-2026-11-06.md). Se incorporan las ramas
  descritas abajo, sin reactivar WhatsApp 4 ni conversaciones pausadas, sin
  responder mensajes antiguos y sin tomar precios del historial. El modo manual
  de esa línea conserva prioridad, también ante avisos de ausencia.
- Más tarde el 2026-11-05, el propietario confirma que WhatsApp levantó la
  restricción y solicita volver a vincular WhatsApp 4. Se retira únicamente su
  ID y teléfono de `WHATSAPP_WEB_SUSPENDED_ACCOUNTS`; se conserva su presencia
  en `WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS` y `auto_connect=false`. Se permite
  iniciar una vinculación QR a petición del propietario y responder manualmente
  a chats individuales iniciados por el cliente. No se habilitan el agente, los
  saludos, avisos de ausencia ni recordatorios de esa línea, ni se reproducen
  tareas acumuladas. Las otras líneas y las pausas individuales no cambian.
- El 2026-11-05, tras otra restricción comunicada por el propietario y el cierre
  `LOGOUT` de las 11:30:19 de Colombia, WhatsApp 4 (`+573247708187`) vuelve a
  quedar suspendido por ID y teléfono, sin vencimiento automático. Esta decisión
  prevalece sobre la activación general del 4 de noviembre: no hay conexión,
  generación de QR, respuestas comerciales, avisos de ausencia ni recordatorios
  desde esa línea. Se conserva además su exclusión de automatizaciones para una
  eventual revisión manual posterior. No se reactiva al terminar el contador ni
  se reproducen tareas acumuladas; requiere comprobar el estado en el teléfono
  y una decisión explícita del propietario. Las demás líneas no cambian.
  Auditoría: [incidente del 5 de noviembre](incidentes/2026-11-05-whatsapp-4.md).
- El 2026-11-04 el propietario vuelve a solicitar el agente en todos los números.
  Tras verificar las tres líneas conectadas, se enciende el interruptor general
  (estaba apagado) y se retira la exclusión manual de WhatsApp 4. Se conservan
  límites de recuperación del conector y todas las pausas de chats, soportes,
  contactos personales y revendedores. La activación aplica a nuevos entrantes:
  se descartan despachos/saludos antiguos y los recordatorios vencidos de la
  línea reactivada pasan a revisión. Esta decisión sustituye su pausa manual
  anterior; una restricción futura vuelve a tener prioridad sobre el agente.
- Más tarde el 2026-11-03, el propietario confirmó que terminó el contador de
  WhatsApp 4 y que la línea funciona en WhatsApp Business del teléfono. Se retira
  la suspensión total de `+573247708187` y su ID para permitir la vinculación
  manual. Se conserva `WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS` y `auto_connect=false`:
  recepción y respuestas manuales en chats iniciados por el cliente, sin bot,
  saludos ni recordatorios automáticos, sin reproducir trabajos acumulados.
- El 2026-11-03, tras una nueva restricción reportada por el propietario y un
  cierre `LOGOUT` registrado a las 14:48:50 de Colombia, WhatsApp 4
  (`+573247708187`) vuelve a quedar suspendido en el CRM por ID y teléfono.
  La pausa no vence al cumplirse seis horas: requiere revisión del operador y
  confirmación desde el teléfono antes de retirar la protección. Bot, saludos,
  recordatorios, conexiones y envíos del CRM quedan detenidos en esa línea.
  Las demás líneas conservan sus reglas y exclusiones.
- La renovación del QR se limita a tres reintentos. Al agotarse, o al recibir un
  estado explícito de bloqueo, se detiene la sesión y se desactiva `auto_connect`.
  Una conexión con tres reconexiones consecutivas fallidas también se detiene.
  No se reintenta hasta que el operador vuelva a conectar. Son límites de
  recuperación del CRM, no una garantía contra restricciones de WhatsApp.
- El 2026-11-02 el propietario solicitó habilitar el agente en todos los números
  conectados. La pausa temporal de WhatsApp 4 ya venció y se retira su exclusión
  manual de la configuración. Esto aplica a nuevos entrantes elegibles; no borra
  pausas de conversaciones, no reactiva soportes ni revendedores y no dispara
  respuestas acumuladas o históricas. Las pausas futuras siguen prevaleciendo.
- Una línea en `WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS` recibe mensajes y admite
  respuestas manuales a chats individuales con entrantes anteriores; no inicia
  chats ni envía a grupos. El agente, el saludo y los recordatorios no responden,
  incluso si venció una pausa temporal de conexión. Se mantiene atención humana.
  No se barren chats, fotos ni stickers automáticamente al vincular; la
  actualización de una conversación queda disponible por acción del operador.
  Versión 1.10.62, 2026-11-02. No requiere acceso a Meta.
- Una línea QR incluida en `WHATSAPP_WEB_SUSPENDED_ACCOUNTS` queda suspendida
  para proteger la cuenta tras restricciones de WhatsApp. No se conecta ni envía
  mensajes desde el CRM; tampoco se despachan turnos al bot ni saludos pendientes.
  Los recordatorios pasan a revisión. Si la misma cuenta QR vuelve a estar
  conectada y lista, se reactivan automáticamente solo los recordatorios que se
  bloquearon por esa suspensión y cuya fecha de aviso es hoy o futura, sin estar
  vencidos. Avisos con fecha pasada y resultados de envío inciertos permanecen en
  revisión; no se manda un lote atrasado ni se repite un envío dudoso. Las líneas
  manuales/suspendidas no se reactivan. Se atiende desde la app oficial del teléfono
  dentro de lo que WhatsApp permita. Esta regla prevalece sobre las demás y no se
  levanta al reiniciar el servidor. Versión 1.10.82, 2026-11-07.
- Si la IA está apagada para la conversación, hay atención humana activa o la
  ventana del canal está cerrada, el agente no responde.
- El flujo comercial determinista usa respuestas rápidas aprobadas en **Ajustes
  → Respuestas rápidas**. No inventa precios, condiciones ni credenciales.
- Si una regla indica silencio o atención manual, no se genera una respuesta
  alternativa con el modelo.
- Un escalado decidido por el agente se registra como `modelo`; no se anuncia
  que el cliente pidió una persona si no lo hizo. El soporte detectado por el
  CRM conserva su motivo `soporte`.

### 1.1. No disponible, activado manualmente por el dueño

- Botón global «No disponible» para descansar; solo propietario/admin lo cambia.
  Se guarda en el servidor y sigue funcionando sin navegador/APK abiertos. Inicia apagado.
- Ante un entrante nuevo y vigente de un chat individual de WhatsApp, responde una
  sola vez por conversación y activación: **«En este momento no estamos disponibles.
  Revisa nuestro horario de atención; una vez estemos conectados te responderemos.»**
  Usa la línea original y texto fijo, sin modelo ni horarios inventados.
- Excluye grupos, Laboratorio, revendedores, contactos personales y aquellos con
  «El agente no le responde». Las restricciones o atención manual de una línea
  siguen teniendo prioridad. No responde a importaciones ni mensajes anteriores.
- El aviso del dueño también aplica a soportes/handoff elegibles, sin levantar su
  pausa ni enviar precios. Se mantiene la clasificación de soporte del entrante.
- Mientras esté activo no salen saludos ni respuestas comerciales, incluidos turnos
  en vuelo. Las respuestas manuales y recordatorios programados conservan sus reglas.
- «Volver a disponible» cancela avisos pendientes y turnos comerciales acumulados;
  el agente continúa con mensajes nuevos y conserva todas las pausas individuales.
  Una nueva activación permite un nuevo aviso por chat. Los envíos inciertos pasan
  a revisión y no se repiten; un fallo previo al transporte tiene reintentos limitados.

### 2. Contactos Revendedor: siempre atención manual

- Si el contacto está guardado como revendedor o tiene la etiqueta **Revendedor**,
  la IA no responde en ninguna de sus conversaciones, aunque el interruptor de
  IA aparezca activo.
- La atención queda para el dueño. La regla aplica a todas las líneas del CRM.
- Una solicitud de compra para revender o al por mayor también pasa al dueño,
  aunque el contacto aún no tenga la etiqueta y mencione una plataforma conocida.
- El CRM toma esta decisión usando la clasificación persistente del contacto,
  que se actualiza al agregar o quitar la etiqueta de revendedor.

### 3. Mensajes con imágenes

- Si el cliente envía una imagen dentro del flujo comercial, el agente guarda
  silencio y deja la conversación para revisión humana.

### 4. Saludo inicial y enlace de Facebook Marketplace

- Desde 1.10.75, el primer saliente comercial y el saludo de Marketplace usan
  el saludo horario de Colombia, incluso si el cliente no escribió «Hola».
  Antes de enviar una pregunta de plataforma, se revisan los entrantes nuevos:
  si ya nombran una plataforma, se cancela la pregunta obsoleta sin entregar un
  mensaje ficticio ni pausar al cliente. La oferta conserva el despacho nuevo
  y se envía con un solo saludo. No se omite la prioridad de soporte o ausencia.
- Ante el primer saludo o mensaje inicial de disponibilidad —incluidos los
  enlaces de artículos de Facebook Marketplace y frases como **«¿Sigue estando
  disponible este artículo?»**— se envía una sola vez el saludo configurado y
  se pregunta: **«¿En qué plataforma tienes interés?»**. Esa consulta no se
  interpreta como una petición de atención humana.
- Si el agente ya saludó en esa conversación, no repite el saludo.
- Si el cliente saluda y después pregunta por una plataforma antes de recibir
  respuesta, la primera contestación responde usando la información aprobada y
  el CRM antepone automáticamente un único saludo en el mismo mensaje según la
  hora de `America/Bogota`: 05:00–11:59 **«Buenos días»**, 12:00–18:59
  **«Buenas tardes»** y 19:00–04:59 **«Buenas noches»**. El precio y las
  condiciones de la respuesta rápida quedan intactos. Si ya hubo un mensaje
  saliente en la conversación, no se añade otro saludo. El control aplica a
  chats individuales de WhatsApp en todas las líneas, no a grupos.
- Aplica en todas las líneas conectadas.
- Una consulta inicial «Información», «Quiero información» o «Para una pantalla
  por favor», sin plataforma, también usa el saludo/pregunta aprobado una vez.
- Implementación corregida en CRM `1.11.21` / Irene
  `2.0.2-strbx-commercial.28` (2026-12-20): el guard determinista conserva la
  pregunta aprobada junto al saludo inicial y evita duplicarla si ya está en el
  saludo configurado. Sin árbol o contexto comercial aprobado, las preguntas
  no autorizadas quedan en silencio y pasan a atención humana.

### 5. Soporte o problema de acceso: nunca ofrecer precio

- Si el texto indica que una cuenta existente tiene problemas, el agente no
  envía la oferta ni el precio de la plataforma mencionada. Guarda silencio y
  deja que el dueño atienda el soporte.
- Ejemplos reconocidos: **«no puedo entrar a Netflix»**, **«ya no tengo acceso a Netflix»**, «no me deja ingresar»,
  «no funciona», «me sale error», «me pide un código», «se salió Disney otra
  vez», «se volvió a salir», «Disney se cayó», «Netflix se bloqueó», «me sacó de
  Netflix» y «se cerró la sesión».
- Esta regla prevalece sobre reconocer el nombre de una plataforma. Mencionar
  Netflix o Disney dentro de un reporte de falla no convierte el mensaje en una
  compra.
- Una solicitud que incluye **«ID de cuenta»** o **«identificador de cuenta»**,
  como «Hola, necesito ayuda con mi cuenta. ID de cuenta: 7378. Plataforma:
  Amazon Prime Video», se considera soporte aunque la plataforma esté en el
  catálogo. La IA se pausa con motivo `soporte`, no envía precio ni respuesta
  rápida, y el chat queda para atención humana.
- También se escala «necesito ayuda con mi cuenta» y los reportes de acceso,
  códigos o errores ligados a una plataforma. Solo se evalúan mensajes nuevos
  de clientes individuales, en todas las líneas; la sincronización histórica no
  dispara la regla.
- También se deja la conversación para atención humana cuando el cliente
  rechaza explícitamente comprar.
- «No tengo acceso/entrada a [plataforma]» se clasifica como problema de una
  cuenta existente, aunque el mensaje cite una respuesta o entrega anterior; se
  pausa la IA y no se envía precio.
- Si el cliente dice que ya compró, tiene o pagó una cuenta/plataforma con
  nosotros y reporta un problema, bloqueo, novedad o recuperación, se trata como
  soporte aunque no lo formule como «no tengo acceso». La IA se pausa antes de
  cualquier oferta; por ejemplo: «Ya tengo Netflix con ustedes, pero se bloqueó
  y tengo el enlace de recuperación».
- También se reconocen «tengo con uds Netflix y me acaba de salir este letrero»,
  «Se me salió Disney», «Solo no ingresa» y «No pude ingresar a esta». Los
  reportes inequívocos de acceso pasan a soporte aunque no repitan el nombre de
  la plataforma en cada mensaje; «no tengo Netflix y quiero comprar» sigue siendo
  una consulta comercial. Evidencia: revisión anonimizada del 1 y 2 de noviembre.

### Herramientas del operador para soporte (1.10.71, 2026-11-04)

- Códigos y Soporte son botones distintos. Soporte crea una solicitud con ID,
  descripción y foto; la API de Streaming Box determina garantía, stock y reemplazo.
- Solo si la API confirma `resolved` + `replaced`, con cuenta nueva y mensaje de
  entrega, se envían esos datos al chat capturado al abrir el formulario, por su línea.
- Pendientes, reparaciones sin reemplazo y falta de stock no envían otra cuenta.
  Un ticket no puede entregarse dos veces ni cambiar de destinatario. Una respuesta
  de envío incierta exige revisar el historial, sin repetir el reporte/reemplazo.
- Esta acción parte del operador; no habilita al agente comercial para resolver
  soportes ni levanta las pausas de conversaciones.
- Desde 1.10.72, una consulta de código rechazada por sesión vencida (401 antes
  de ejecutar la consulta) renueva la sesión y se repite una sola vez. Si falla,
  se solicita reconectar manteniendo ID/plataforma. No se repiten límites de
  códigos, errores de red inciertos ni ventas o reemplazos; no cambian reglas del bot.

### 6. Solicitud de pago

- «¿Tienes llave?», «¿A dónde te giro?», «¿Dónde puedo depositar?»,
  «Me regala porfa la llave para depositar» y «Pa el pago» usan `/pago` solo
  después de oferta/proceso. Se entrega luego al dueño para validar; una
  negación, «ya te giré/deposité» o un problema con una clave no envía datos.
  Nunca se calcula ni cambia un destinatario bancario.
- «Reactivar», «reactivación» o «activar de nuevo» una plataforma se tratan como
  posventa y quedan al dueño, salvo una compra nueva explícita; no se cotiza
  como nueva una renovación ni se aprueban descuentos antiguos del chat.
- Antes de esta rama, «Mi pantalla está bloqueada», «Tengo un probemos con mi
  cuenta» y «La contraseña no es así» se dejan para soporte aunque no nombren
  plataforma. «Te compré una pantalla de Prime» se trata como posventa, salvo
  que el cliente pida explícitamente una compra nueva. Renovaciones, «Para
  cancelar el mes» y diferencias con el precio del anuncio requieren al dueño.

- «Me envías para enviar el dinero», «¿A dónde puedo pagar?» y «El pago a este
  mismo número» solicitan los medios guardados solo después de una oferta o
  de `/proceso`. No se infiere un pago sin contexto ni se repiten datos ya enviados.

- Después de una oferta de plataforma o de explicar el proceso, si el cliente
  solicita el medio de pago, el Nequi o dice que va a pagar por Daviplata, se
  envía la respuesta rápida correspondiente:
  - Nequi → `/nequi`; si no existe una respuesta rápida única, usar `/pago`.
  - Otros medios o Daviplata → `/pago`.
- «¿A qué número?» o «¿A cuál número?» también solicitan `/pago` cuando ya se
  ofreció una plataforma o se explicó `/proceso`; se aceptan «por favor» y
  variantes como «¿a qué número te envío?» o «¿a cuál número te consigno?».
  Sin ese contexto, o si pregunta a qué número llamar/escribir por soporte,
  no se infiere intención de pago. Una respuesta de pago ya enviada cierra ese
  paso: no se reutiliza una oferta anterior para repetir los datos.
- Ejemplo incorporado (2026-11-02, `1.10.63`): saludo → Netflix / por favor →
  respuesta rápida de Netflix → «Sí por favor» → `/proceso` → «A qué número ?»
  → `/pago` y atención humana. Usa los datos configurados, sin números bancarios
  escritos en la regla ni consultas a la IA. Si falta `/pago` o hay varias
  plantillas candidatas, guarda silencio y pasa al dueño.
- Después de enviar los datos de pago, la atención se entrega al dueño para que
  revise la operación. Un mensaje que afirma que ya pagó no debe provocar que se
  vuelvan a enviar los datos automáticamente.
- «¿Tiene Daviplata?» y «¿Consigno a este número?» también usan `/pago` después
  de una oferta o de `/proceso`. «Me envías la cuenta/cuánta porfa» solo se toma
  como solicitud de datos bancarios si el último paso fue `/proceso`; fuera de
  ese contexto queda para revisión humana. Nunca se interpreta como autorización
  para entregar credenciales.
- «Ya pagué Netflix», «Ya hice la transferencia» o «Ya te envié el pago» pasan
  directamente al dueño: no generan otra oferta ni repiten datos de pago.
- Si pide el medio de pago antes de que se haya ofrecido una plataforma o
  explicado el proceso, no se envía información de pago; se deja para revisión
  humana.

### 7. Confirmación de interés y proceso

- «Dame un momento», «Espera», «Ya vuelvo» y «Dame un minuto porfa» guardan
  silencio sin handoff ni repetición de ofertas. Se conserva el paso previo.
  Una solicitud de pago o soporte dentro del mensaje conserva prioridad, y
  la intervención del operador sigue pausando la conversación.
- Después de una oferta, una confirmación clara —por ejemplo, «sí, me interesa»,
  «dale», «perfecto» o «lo quiero»— envía la respuesta rápida `/proceso`.
- Después de explicar el proceso, una confirmación por sí sola no envía otra
  oferta ni los datos de pago. El agente espera que el cliente solicite cómo
  pagar o que el dueño continúe.
- «Porfa», «Por favor», «Siii dale», «Sii porfavor» y «Sí señor» confirman interés
  únicamente si ya se envió una oferta. Usan `/proceso` y no adelantan el pago.
- «Okay perfecto», «Okey perfecto», «Por fis» y «Sí porfis» también confirman
  una oferta. Si el mensaje pide una plataforma nueva, se cotiza esa plataforma
  antes de interpretar la frase como aceptación del producto anterior.
- Un «Gracias» o «Muy amable» aislado guarda silencio sin pausar el flujo. No
  repite mensajes; una intervención humana real sigue pausando la IA.

### 8. Interés en una plataforma

- Si pregunta por otras plataformas «aparte de», «a parte de», «excepto» o
  «además de esas», no se cotizan las excluidas. Sin un catálogo aprobado para
  responder alternativas, se deja al dueño. No se inventa stock ni selección.
- «Chat gpt» y «GPT Plus» se reconocen como alias de ChatGPT, pero solo pueden
  responder con una ficha única aprobada `/chatgpt`; si falta, siguen manuales.
- Cuando el cliente nombra una plataforma del catálogo, se envía el texto de su
  respuesta rápida configurada. Desde 1.10.79, las plataformas vinculadas toman
  tarifa y duración de **Ajustes → Plataformas y precios** mediante `{{precio}}`
  y `{{dias}}`; `{{plataforma}}` es opcional. El resto del texto conserva las
  condiciones aprobadas. Nuevas plataformas y alias se agregan en esa sección;
  desactivarlas impide ofrecerlas y usarlas en combos.
- Si pide dos a diez plataformas concretas con tarifa vigente y respuesta
  aprobada, se suman los valores enteros COP del catálogo, sin descuentos.
  «Netflix + Prime Video» responde **«Netflix + Prime Video: $24.000 COP por
  30 días.»** con las tarifas actuales de 15.000 y 9.000. Si difieren las
  duraciones se indica la de cada producto. Una combinación nueva incluye
  todos los productos solicitados, incluso alguno cotizado anteriormente;
  repetir la misma combinación guarda silencio.
- Ante tarifa ausente, producto inactivo, datos inválidos o más de diez
  plataformas, no se envía una suma parcial y se entrega al dueño. Soporte y
  revendedores se evalúan antes. No se toman precios del historial ni del modelo.
- El agente comercial consulta el perfil y catálogo antes de cada turno;
  si el CRM no responde, no reutiliza tarifas ni respuestas rápidas cacheadas.
  La importación explícita solo toma un precio y duración inequívocos de
  respuestas rápidas aprobadas, conserva condiciones y no pisa tarifas existentes.
- Si ya se envió la respuesta rápida de una plataforma y el cliente vuelve a
  mencionarla antes de avanzar a otra etapa comercial, no se repite el mismo
  precio y condiciones. El bot guarda silencio sin pausar la IA; una respuesta
  rápida de otra plataforma inicia un nuevo paso. `/proceso` conserva la oferta
  anterior para evitar repetirla; después del pago el flujo se entrega al dueño.
- El catálogo reconocido actualmente incluye Netflix, Disney/Disney+, Prime
  Video, Spotify, Max/HBO, Paramount+, Crunchyroll, YouTube, Apple TV, IPTV,
  Canva, CapCut, ChatGPT, Notion, DirecTV Go y Gemini.
- Se reconocen algunos errores frecuentes al escribir Netflix, como «neflix»,
  «netlix», «netflx» y «netfilx».
- «Amazon» también se interpreta como Prime Video. «Spoty» se reconoce como
  Spotify. Si preguntan si hay o manejan cuentas, Irene responde «Sí.» y usa
  solo la respuesta rápida aprobada de un mes; no agrega ofertas de varios
  meses. Sin stock confirmado, tarifa o plantilla única guarda silencio y escala.
  No se toman tarifas de las conversaciones para crear esa plantilla.
- Si el cliente pregunta por Disney o Prime Video como producto, se envía la
  respuesta rápida de esa plataforma. Si menciona la plataforma dentro de una
  falla de acceso, prevalece la regla de soporte.
- «Disney+» también se reconoce escrito como «Disney +» con espacio. Ese signo
  forma parte del nombre del producto y no debe escalar por sí solo: se envía la
  respuesta aprobada de Disney. Si después del signo se identifica otro producto,
  se aplica la regla de combos; si el segundo producto no se puede identificar,
  se guarda silencio y se pasa al dueño.
- Si el cliente ya saludó en los mensajes recientes y el agente aún no le ha
  contestado, el CRM antepone al contenido de la respuesta rápida el saludo
  correspondiente a la hora de `America/Bogota`. Si ya hubo un mensaje saliente,
  no lo repite. El precio y las condiciones siguen saliendo solo de la respuesta
  aprobada.
- Si no existe exactamente una respuesta rápida válida para la plataforma, no
  se elige una al azar: el agente guarda silencio y deja el chat al dueño.
- La comparación con respuestas anteriores admite el saludo horario que añade
  el CRM; «Buenas tardes» delante de una oferta no causa que se pierda el paso
  comercial ni que se repita el precio.
- Por confirmación del propietario el 2026-11-02, `/disney` conserva su respuesta
  aprobada de $12.000. No se aprende otro precio a partir de ejemplos del historial.
- Precios adicionales confirmados por el propietario el 2026-11-02: Crunchyroll
  $9.000 (`/crunchyroll`), Paramount $12.000 (`/paramount`) y HBO/Max $9.000
  (`/max`). Los alias «HBO», «Max» y «HBO Max» usan la misma respuesta aprobada.
  El propietario confirmó que los tres precios corresponden a 30 días; cada
  respuesta rápida debe decirlo explícitamente. No se añade garantía ni otra
  condición no confirmada. El soporte y las pausas del chat conservan prioridad.

### 9. Ambigüedad y mensajes fuera del flujo

- Una pregunta explícita por «combos», sin varias plataformas concretas,
  usa el atajo `/combos` existente con hasta tres ejemplos de pares calculados
  desde las tarifas activas. Prioriza Netflix, Prime Video y Disney cuando
  están configuradas; permite combinaciones de otras plataformas del catálogo.
  Los ejemplos también aparecen al usar /combos manualmente y no se duplican
  al editar su texto. Si no hay un atajo único, guarda silencio y escala.
  Al indicar las plataformas aplica la suma del catálogo descrita arriba.
- Si el cliente responde algo distinto a una plataforma después de que se le
  preguntó qué le interesa, el agente no improvisa ni manda precios.
- Una respuesta no reconocida permite que el dueño intervenga o que el cliente
  aclare; si el flujo sigue sin poder clasificarse, se deja para atención
  humana.
- Si pide más de diez plataformas o falta una respuesta aprobada para alguna,
  el agente no elige una por el cliente: guarda silencio y escala. Las ofertas
  concretas de hasta diez plataformas conservan la regla de la sección 8.
- Cualquier caso que no encaje de forma segura en las reglas anteriores termina
  sin respuesta automática y queda para el dueño.

### 10. Aprendizaje diario supervisado

- Desde `1.10.81`, cada frase aprendida debe aparecer literalmente —normalizando
  mayúsculas, tildes y puntuación— en un ejemplo de cliente con respuesta humana
  legible. Las entregas y datos ocultados no acreditan una respuesta útil. La
  comprobación se aplica al generar, aprobar y exportar; no se envía la evidencia
  al agente como parte de la regla activa. «Cancelo», «consigno» y «desactivada»
  pertenecen al árbol fijo, no a reglas aprendidas por inferencia.
- Las dos propuestas del 6 de noviembre se descartan durante la validación
  solicitada por el propietario: el ejemplo de viaje no respalda sus frases y
  una confirmación de número de pago se interpretó erróneamente como intento
  de saltarse el proceso. No se activan ni se repite el análisis LLM ya terminado.

- Desde 1.10.75 se rechazan marcadores como «dato de acceso oculto» y preguntas
  genéricas como «cuánto vale»; no son evidencia de una intención concreta.
  `/combos` exige una referencia explícita a combos en todos los disparadores.
  Atajos de soporte como `/enlace`, `/hogar`, `/celular` y `/cerrarsesion` no se
  aprenden como respuestas automáticas. Se valida al generar, aprobar y exportar,
  incluso para reglas antiguas. Las dos propuestas inseguras del 5 de noviembre
  se rechazan por la autorización del propietario, sin activarlas.
- Cada día, después de las 2:00 a. m. de `America/Bogota`, se revisa únicamente
  el día calendario anterior. La fecha local es única por organización: un día
  completado no vuelve a enviarse al modelo ni se importa el historial anterior.
- Solo se consideran conversaciones individuales de WhatsApp donde el dueño
  intervino. Se excluyen grupos, conversaciones de prueba, revendedores y
  contactos personales excluidos; no se usan los chats de otros canales.
- Antes de llamar a la API configurada en Ajustes → IA se eliminan teléfonos,
  correos, enlaces, números de cuenta y códigos. Se analizan como máximo 12
  conversaciones por día y se limita la salida a 750 tokens. No se guardan
  transcripciones completas ni identificadores de contacto como evidencia.
- Se omiten mensajes con campos de usuario, contraseña, API key o licencia,
  entregas de cuentas y archivos en base64. Los tokens largos y códigos aislados
  se ocultan antes de preparar ejemplos o reglas para la API.
- La IA únicamente propone frases de activación y una acción cerrada:
  atención del dueño o una respuesta rápida existente. No redacta mensajes,
  precios, medios de pago ni credenciales.
- Las propuestas quedan pendientes. Solo el propietario/administrador puede
  aprobarlas; rechazarlas no cambia el agente. Una regla aprobada solo coincide
  con las frases específicas guardadas y usa el texto exacto de la respuesta
  rápida. Nunca se inserta en el prompt ni consume tokens en cada conversación.
- Las reglas fijas de soporte, atención humana, revendedores, pagos y catálogo
  tienen prioridad. El aprendizaje no puede redefinirlas ni responder en un
  caso que el árbol fijo ya pasó a atención humana.
- El módulo **Agente → Aprendizaje** muestra fecha, conteos, propuestas,
  evidencia anonimizada e historial de los últimos 30 análisis.

## Mantenimiento del registro

La Bandeja muestra una cola de pendientes de los últimos 30 días, 20 por página,
con motivo, fecha, espera y acceso al chat. Prioriza códigos y soportes; excluye
grupos, pruebas, revendedores, personales, agradecimientos aislados y casos ya
respondidos. Un aviso de ausencia no resuelve una solicitud. Los pendientes se
agrupan por códigos, soporte y conversaciones por responder. El operador puede
marcar una selección o toda la cola como atendida; la marca solo cubre el mensaje
entrante actual. Un mensaje nuevo vuelve a aparecer. Esta acción no envía
respuestas, no cambia etiquetas, etapas ni pausas del agente.

Cada cambio del árbol debe añadir una entrada al historial y actualizar la
regla correspondiente arriba. La entrada debe indicar fecha, versión o commit,
qué mensaje activa la regla y qué hace el agente. Si una regla deja de aplicar,
márcala como retirada en el historial; no la borres sin dejar constancia.

## Historial

| 2026-12-30 | Candidato `1.11.39` / Irene `2.0.2-strbx-commercial.27` | Permite confirmaciones naturales solo después de la guía Netflix completa y muestra al operador el estado consultando/enviado/revisión sin exponer el código. |
| 2026-12-20 | `1.11.21` / Irene `2.0.2-strbx-commercial.28` | Restaura en código el saludo inicial con la pregunta de plataforma ya aprobada; evita duplicados y bloquea preguntas del modelo sin contexto comercial autorizado. |
| 2026-12-13 | Candidato `1.11.8` / Irene `2.0.2-strbx-commercial.27` | Si falta el bloque del árbol comercial, no se abre el modelo; silencio y handoff interno. |
| 2026-12-13 | Producción `1.11.7` / Irene `2.0.2-strbx-commercial.26`, commit `5986003` | Limita las respuestas a ramas e información aprobadas, bloquea ejemplos de plataformas no solicitadas, preguntas improvisadas y frases indirectas de revisión del dueño; ambigüedad sin rama aprobada queda en silencio y con handoff interno. |
| 2026-12-13 | Producción: `1.11.6` / Irene `2.0.2-strbx-commercial.25` | Respuesta manual o modo manual antiguo: el siguiente mensaje del cliente reactiva Irene y despacha solo ese entrante, excepto con pausa explícita posterior, soporte u otro handoff. No reproduce el historial. |

| 2026-12-13 | Producción: `1.11.5` / `2.0.2-strbx-commercial.25` | Si preguntan por disponibilidad de Spotify/Spoty, Irene responde «Sí.» y usa solo la oferta aprobada de un mes; la falta de stock, tarifa o plantilla conserva el silencio y el escalado. |
| 2026-12-12 | `1.11.3` / `2.0.2-strbx-commercial.24` | Producción: las preguntas o reclamos de garantía durante una venta escalan en silencio. Retractaciones del agente sobre información comercial se bloquean en Irene y en la API del CRM; se pausa la IA y no se envía el texto al cliente. |
| 2026-12-12 | `1.11.2` / `2.0.2-strbx-commercial.23` | Producción: «Disney con ESPN» se normaliza a la única plataforma Disney activa y usa su plantilla/precio configurados; Disney sin ESPN conserva su escalado silencioso. El modal de venta deja de pedir inventario de todas las plataformas antes de mostrar el catálogo. |

| 2026-12-12 | `1.11.1` / `2.0.2-strbx-commercial.22` | Identidad Irene; reemplaza el handoff heredado por escalado interno silencioso; bloquea promesas de atención humana y atajos sin enviar en el chat. Revisión: 5 anuncios no aprobados en 794 respuestas de IA del último mes. |

Cambios del 2026-11-19, CRM `1.10.113` y agente `2.0.2-strbx-commercial.18`: autorización a partir de la guía completa del negocio, consulta exclusiva de Netflix Temporal, motivos internos de silencio y apartado de renovaciones con datos del pedido anterior.

| 2026-12-04 | `1.10.134` / `2.0.2-strbx-commercial.20` (candidato) | Ajusta los casos ambiguos de número/cuenta y pago negado para escalar en silencio, mantiene las preguntas generales informativas en el modelo y reduce duplicación de reglas en la guía para no superar el límite del editor. Incluye comprensión y avisos del agente de 1.10.133. |
| 2026-11-15 | `2.0.2-strbx-commercial.15` | Disney Estándar/sin ESPN pasa a escalado silencioso y nunca se sustituye por Premium; se reconoce el alias `disnet`, se escala una elección entre plataformas y se acepta «me la regalas» como confirmación solo tras una cotización vigente. |
| 2026-11-16 | `1.10.98` / `2.0.2-strbx-commercial.16` | Una unidad de combo suma tarifas confirmadas; la reactivación manual reenvía el turno con replay para que el agente responda mensajes ya leídos sin duplicarlos. |

Cambios del 2026-11-08, versión `1.10.84`: una consulta de compra que escriba
«Disney +» ya no se escala por tomar el signo del nombre Disney+ como separador
de combos. Se responde con la respuesta rápida aprobada de Disney; una segunda
plataforma identificada sigue el flujo de combos y una plataforma desconocida se
deja para atención humana.

Cambios del 2026-11-07, versión `1.10.79`: catálogo editable de tarifas COP,
duración y alias; respuestas rápidas con valores centrales, suma determinista
de combos y consulta vigente por turno. Soporte y las pausas conservan prioridad.

| Fecha | Versión / commit | Cambio |
|---|---|---|
| 2026-12-10 | `1.10.148` (candidato) | Agrupa recordatorios pendientes de un mismo chat y línea en un solo mensaje, con plataforma/fecha en negrilla y validación individual de cada pedido. |
| 2026-12-09 | `1.10.140` (candidato) | Recepción y visualización de adjuntos individuales en la línea Rust; archivos disponibles para el agente bajo las reglas habituales. |
| 2026-12-07 | `1.10.136` | Excluye CapCut Pro (1 Dispositivo) de los recordatorios nuevos y omite los ya pendientes o en revisión; conserva las demás variantes de CapCut. |
| 2026-11-11 | `1.10.96` | Stock real cada minuto con vencimientos y equivalencias, lectura por organización/producto/duración y caducidad a los 150 segundos; sin respaldo de casillas manuales ni cotizaciones cuando no se puede verificar. |
| 2026-11-09 | `1.10.87` | Implementación aprobada de la revisión del día: pago/aceptación, Paramount+, producto individual tras combo, Spotify 10.000/30 días, confianza/disponibilidad, contexto vigente, auditoría y retomada explícita de pendientes. Códigos con selección de suscripción y bloqueo entre pestañas; avisos de sistema filtrados por origen. |
| 2026-11-07 | `1.10.82` | Los recordatorios futuros que quedaron en revisión por suspensión se reanudan al quedar lista la misma línea original; conserva en revisión avisos vencidos, líneas manuales y envíos inciertos. |
| 2026-11-07 | `1.10.81` | Validación completa del día 6: variantes de Netflix y pago con contexto, soporte prioritario y evidencia legible por frase. Se descartan dos propuestas inseguras sin repetir consumo de API. A petición posterior del dueño, botón para devolver a la IA el control de un chat y atender mensajes nuevos, conservando exclusiones. |
| 2026-11-07 | `1.10.80` | Se extrae primero el texto alternativo de mensajes interactivos. Un texto sin contenido, adjunto ni cita no crea chat ni dispara automatizaciones; recuperar texto antiguo solo actualiza las vistas. |
| 2026-11-06 | `1.10.77` | La cola de pendientes se organiza por motivo y permite marcar seleccionados entre páginas o cerrar todos los pendientes actuales. La marca queda asociada al mensaje entrante exacto; nuevos mensajes reaparecen. Es una acción manual de organización, no modifica las reglas automáticas del agente. |
| 2026-11-06 | `1.10.75` | Mejoras aprobadas tras la revisión del día: pagos por llave/giro/depósito con contexto, silencio ante espera, exclusiones de plataformas, reactivaciones manuales, saludo horario y cancelación de preguntas obsoletas. Cola de pendientes paginada y validación estricta de aprendizaje; WhatsApp 4 conserva atención manual. |
| 2026-11-05 | `1.10.74` (configuración, posterior) | El propietario confirma fin de la restricción y pide volver a vincular WhatsApp 4. Se habilita el QR manual conservando automatizaciones pausadas, auto_connect desactivado y revisión de tareas antiguas. |
| 2026-11-05 | `1.10.74` (configuración) | Nueva restricción de WhatsApp 4: suspensión por ID y teléfono sin caducidad, automatizaciones excluidas y recordatorios a revisión. La auditoría registra 5 salientes automáticos y 10 del operador, sin mensajes posteriores al cierre; no establece la causa de la sanción. |
| 2026-11-05 | `1.10.73` | Botón global No disponible, estado persistente y un aviso por chat/activación. Prioridad sobre respuestas comerciales, conservación de exclusiones y pausas, cancelación de pendientes al regresar y protección de entregas inciertas. |
| 2026-11-04 | `1.10.72` | Recuperación de sesión expirada en Códigos con un solo reintento ante 401 previo a efectos; login conserva el contexto y bloqueo de consultas simultáneas. Se mantienen límites y pausas comerciales. |
| 2026-11-04 | `1.10.71` | Se separan Códigos y Soporte; un reporte del operador que la API resuelve con reemplazo entrega sus datos al chat de origen una sola vez. Los pendientes y envíos inciertos conservan revisión humana. |
| 2026-11-04 | `1.10.70` | Revisión de 685 mensajes de 84 chats del día anterior. Ofertas de hasta tres plataformas con atajos aprobados, alias Amazon, confirmaciones compuestas y pago implícito; prioridad de soporte, posventa, renovación y reventa. Se protege la evidencia de aprendizaje y se reactiva el agente global en las tres líneas por solicitud del dueño, conservando las pausas por chat y descartando tareas antiguas. |
| 2026-11-03 | `1.10.69` (configuración) | El propietario confirma fin de la restricción y funcionamiento en el teléfono. Se habilita otra vez la conexión manual de WhatsApp 4; se conservan bot y recordatorios pausados y auto_connect desactivado. |
| 2026-11-03 | `1.10.69` | Nueva restricción en WhatsApp 4: pausa por ID y teléfono sin vencimiento, QR y reconexiones con límite, bloqueo inmediato por estado y revalidación antes del envío. Auditoría sin evidencia de duplicados automáticos ni envíos automáticos sin entrante reciente. |
| 2026-11-02 | `1.10.68` (configuración) | El propietario aprueba Crunchyroll a $9.000, Paramount a $12.000 y HBO/Max a $9.000. Se guardan los atajos únicos `/crunchyroll`, `/paramount` y `/max` para el agente de todas las líneas elegibles. |
| 2026-11-02 | `1.10.68` | Revisión de 2.083 mensajes de 176 chats individuales: nuevos reportes de soporte, consultas iniciales sin plataforma, confirmaciones breves, Daviplata y destino del pago, silencio ante pago confirmado y agradecimientos, y continuidad del contexto con saludo horario. El propietario confirma Disney a $12.000 y solicita agente en todas las líneas conectadas tras vencer la pausa de WhatsApp 4; se conservan exclusiones por conversación. |
| 2026-11-02 | `1.10.63` | La pregunta «¿A qué número?» tras oferta/proceso usa `/pago` y entrega la atención al dueño. Se documenta la secuencia completa de la conversación; no aplica sin contexto comercial, ante soporte ni después de enviar los datos de pago. |
| 2026-11-02 | `1.10.62` | Se añade atención manual por línea: conserva recepción y respuestas del operador, mantiene apagados bot, saludos y recordatorios, y no inicia chats ni envía a grupos. Una pausa con fecha de fin habilita el inicio manual, nunca dispara una conexión ni trabajos acumulados. |
| 2026-11-02 | `1.10.61` | Una conexión QR suspendida no recibe turnos comerciales ni saludos automáticos. Sus recordatorios pasan a revisión; la suspensión prevalece tras reinicios y se conserva la atención manual desde la aplicación oficial. |
| 2026-11-01 | `1.10.59` | La primera respuesta automática en un chat individual de WhatsApp antepone «Buenos días», «Buenas tardes» o «Buenas noches» según la hora de Colombia cuando el cliente ya saludó; conserva la respuesta comercial aprobada y no repite saludo si la conversación ya tuvo un saliente. |
| 2026-10-31 | `1.10.57` | El saludo inicial reconoce «¿Sigue estando disponible este artículo?» con enlace de Marketplace y evita que el agente lo escale como petición de una persona. Además, los reportes de clientes que ya compraron («Netflix se bloqueó», una novedad o recuperación) pasan a soporte antes de cotizar. |
| 2026-10-28 | `1.10.54` | Si el cliente vuelve a nombrar la misma plataforma después de recibir su respuesta rápida, no se repiten el precio y las condiciones. Se mantiene el flujo disponible para otra plataforma o para avanzar a `/proceso`. |
| 2026-10-28 | `1.10.53` | Se reconoce «no tengo acceso/entrada a Netflix» y variantes con «ya» como soporte. Se pausa la IA antes de la respuesta comercial para evitar enviar el precio a un cliente que reporta que perdió acceso. |
| 2026-10-28 | `1.10.48` | Se corrige el nombre de una clave foránea de la migración para cumplir el límite de MariaDB; no cambia el comportamiento del árbol. |
| 2026-10-27 | `1.10.39` | Si el cliente saluda antes de preguntar por una plataforma, el agente inicia su primera respuesta reconociendo el saludo y responde la consulta en un solo mensaje natural; deja de enviar la respuesta rápida de precio desnuda. Se aplica en todas las líneas y también a perfiles comerciales ya guardados. |
| 2026-10-28 | `1.10.44` | Un ID de cuenta o una solicitud de ayuda/acceso asociada a una plataforma pasa a soporte antes de cualquier cotización. La IA se pausa, no responde comercialmente y la sincronización histórica no activa el cambio. |
| 2026-10-28 | `1.10.47` | Se agrega el análisis incremental diario de chats individuales de WhatsApp con intervención humana. La API produce propuestas anonimizadas y limitadas; solo reglas aprobadas se aplican como coincidencias deterministas, sin sobrepasar el árbol fijo. |
| 2026-10-27 | `1.10.35` / `0c19dc4` | Los reportes de acceso como «se salió Disney otra vez» pasan a soporte sin enviar precios; los contactos Revendedor quedan excluidos de todas las respuestas automáticas. |
| 2026-10-27 | Registro inicial | Se documentan el saludo de Marketplace, las respuestas rápidas por plataforma, el proceso de compra, los medios de pago y las reglas de silencio/escalado que ya estaban implementadas. |
