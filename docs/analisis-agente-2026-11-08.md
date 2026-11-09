# Revisión de atención — 8 de noviembre de 2026

## Alcance

Corte parcial del día solicitado: **00:00 a 21:11:14 de America/Bogota**
(05:00 UTC del 8 de noviembre a 02:11:14 UTC del 9). La selección utiliza
`wa_timestamp` y recurre a `created_at` solo cuando no hay fecha de WhatsApp.
Se revisaron textos y metadatos; no se interpretaron imágenes, documentos o
audios ni se consultó el historial de otros días.

La consulta se ejecutó en una transacción de solo lectura, limitada a la
organización del propietario. La evidencia se depuró dentro de la VPS;
entregas, credenciales, códigos, teléfonos, correos y enlaces se ocultaron.
Las referencias Cxxx son seudónimos exclusivos de este corte. Los archivos
temporales se retiran al finalizar; el informe conserva ejemplos breves sin
identificadores de clientes.

No se ejecutó el Laboratorio ni otra evaluación mediante la API de IA del CRM.
Las comprobaciones adicionales fueron locales al clasificador de la imagen
activa y no enviaron mensajes a clientes.

## Volumen y exclusiones

- **117 chats individuales, 1.483 mensajes** registrados en el día.
- Se excluyeron de la revisión comercial 8 chats marcados como personales o
  revendedores, con 126 mensajes. Son 3 personales y 6 revendedores, con uno
  que pertenece a ambas categorías. No registran respuestas automáticas hoy.
- Los **77 grupos, 3.293 mensajes**, solo se contaron mediante agregación SQL;
  sus contenidos no se leyeron.
- De los 109 chats restantes se retiraron dos avisos de WhatsApp de aprendizaje
  de IA (C028/C061, un mensaje cada uno), una conversación personal sin marcar
  (C062, 22 mensajes) y una conversación con un proveedor (C089, 36 mensajes).
  No se extrajeron reglas comerciales de esos contenidos ni se cambiaron sus
  fichas por inferencia. Conviene que el propietario marque las exclusiones.

La base comercial resultante es de **105 chats y 1.297 mensajes**:

| Línea | Chats | Entrantes | Humanos | Automáticos |
|---|---:|---:|---:|---:|
| WhatsApp 2 | 50 | 400 | 259 | 59 |
| WhatsApp 4 | 53 | 313 | 176 | 75 |
| WhatsApp principal | 2 | 10 | 5 | 0 |
| **Total** | **105** | **723** | **440** | **134** |

Los 134 automáticos aparecen en 69 chats: 41 saludos/preguntas iniciales,
53 cotizaciones, 15 explicaciones del proceso, 9 mensajes de pago,
5 respuestas de combos y 11 avisos de ausencia. No equivalen a 134 ventas
ni a 69 conversaciones resueltas.

En los mensajes seleccionados no quedan estados `failed`. Hay recepción y
respuesta automática en WhatsApp 4; los casos de silencio de este informe no
demuestran una caída general de esa línea. La principal solo tuvo dos chats
comerciales en el corte, ambos con atención humana previa; su ausencia de
automáticos tampoco acredita un fallo del transporte.

## Qué está funcionando

- C038, C054, C069, C075 y C090 muestran saludo, cotización, proceso y pago
  automáticos en secuencia. C006 y C034 pasan directamente de oferta a pago
  ante una solicitud explícita. El escalado después de `/pago` es deliberado:
  la validación del comprobante corresponde al dueño.
- C082/C084 mantienen el soporte fuera de las ofertas comerciales; los
  contactos personales y revendedores marcados tampoco reciben automáticos.
- C108 cotiza Netflix + Disney a **27.000 COP**, coherente con el catálogo.
  Las ofertas revisadas de Netflix, Disney, Prime Video, HBO/Max, Paramount
  y Crunchyroll coinciden con las tarifas aprobadas actuales.
- En 123 automáticos comerciales distintos del aviso de ausencia, el intervalo
  desde el último entrante anterior tiene mediana de **11 segundos** y percentil
  90 de **13 segundos**. Es una medida basada en timestamps de mensajes,
  no una medición de entrega al teléfono ni de tiempo de la API del modelo.

## Mejoras prioritarias

Las siguientes son propuestas con evidencia, **no nuevas reglas activadas**.

### 1. Reconocer aceptación y solicitudes de pago naturales

El agente conoce la plataforma y su oferta, pero pierde expresiones normales:

| Caso | Texto del cliente después de oferta/proceso | Respuesta que falta |
|---|---|---|
| C007 | «Me regalas 1 cuenta por favor» | `/proceso` |
| C013 | «Si la quiero» | `/proceso` |
| C050 | «Listo me vendes una» | `/proceso` |
| C066 | «Vale» seguido de «Si» | Evaluar el turno conjunto y enviar `/proceso` una vez |
| C058 | «Vale a qué número envío» | `/pago` |
| C070 | «Me regalas medio pago» | `/pago` |
| C085 | «Número!» | `/pago`, solo con contexto comercial |
| C096 | «A q #», «X fa el #» | `/pago`, solo con contexto comercial |
| C099 | «A qué numer» | `/pago`, solo con contexto comercial |
| C104 | «Me regalas el número para hacerte la transferencia» | `/pago` |
| C109 | «A donde hago el pago?» | `/pago` |
| C097 | «Porfavor los datos para el pago» | `/pago` |
| C057 | «A donde trasnfiero disculpa» | `/pago` |

En estos recorridos el dueño terminó enviando proceso o pago. Las simulaciones
confirman huecos del reconocimiento actual; no prueban por sí solas qué
despacho ejecutó cada rama histórica, porque pudo haber reactivaciones o
intervenciones humanas entre mensajes.

**Causa comprobada:** varias preguntas de número exigen coincidencia de toda
la frase; «vale» al inicio o un sufijo adicional las invalida. «Medio pago»,
«donde hago el pago», «número» aislado y las abreviaturas no están cubiertos.
Las confirmaciones tampoco cubren «la quiero», «me vendes una» o «vale si».
Después de una oferta/proceso, la salida por defecto termina en handoff.

**Propuesta:** ampliar estas formas concretas y normalizar cortes de renglón y
cortesías. Mantener la exigencia de oferta/proceso previo para «número» y `#`;
soporte, negaciones, pagos realizados y deduplicación conservan prioridad.
No inferir aprobación de pago ni entregar cuentas a partir de estas frases.

### 2. Revisar el turno más reciente antes de cotizar

C032 escribió «En Netflix» a las **16:44:47**, y «Ya hize el pago» a las
**16:44:51**. El segundo mensaje ya estaba guardado a las **16:44:52**; el
agente volvió a cotizar a las **16:44:58**. No es únicamente una importación
tardía del mensaje del cliente.

La variante «hize» no coincide con la detección de «ya hice el pago». Una
simulación con ambos renglones devuelve la oferta de Netflix. Hay dos puntos
que corregir: reconocer esa confirmación como pago ya efectuado y volver a
validar mensajes nuevos antes de enviar una decisión calculada con un turno
anterior. La reacción debe ser atención humana para validar el pago.

También C053 recibió dos preguntas iniciales: a las **11:35:28** y
**11:35:36**. Netflix ya estaba guardado desde las **11:35:35** antes de la
segunda pregunta. Saludo de Marketplace y saludo del agente deben compartir
la misma deduplicación; una plataforma conocida elimina la pregunta redundante.

C043 y C109 muestran preguntas muy cercanas a la entrada de la plataforma,
pero sus marcas de guardado son posteriores o del mismo segundo que el saludo;
no se presentan como confirmación adicional del mismo orden de ejecución.

### 3. Mantener coherencia cuando interviene una persona

C013 registra proceso humano a las **16:38:21** y pago automático a las
**16:38:54**. C108 registra pago humano a las **14:55:28** y respuestas
automáticas de combos desde las **15:00:33**. Los mensajes humanos ya estaban
guardados; el patrón también estaba pendiente en la revisión del día 6.

El corte no tiene una bitácora de cada activación/desactivación de la IA:
no permite descartar que el dueño la reactivara expresamente entre esos
mensajes. Por eso no se atribuye toda coexistencia a un fallo.

**Propuesta:** registrar los cambios de control con actor, hora y motivo;
cancelar turnos en vuelo al tomar control humano y comprobar otra vez el
estado antes de enviar. La reactivación expresa debe quedar diferenciada.

### 4. Entender variantes, referencias de combos y consultas múltiples

- **Alias:** C045 dice «Primevideo» y C060 «cronyiroll». El catálogo consultado
  no contiene esos alias y el reconocimiento mínimo del agente tampoco.
  Son variantes concretas para añadir, conservando la prioridad de soporte.
- **Referencia a un combo ofrecido:** C009 dice «Ese de 24» tras los ejemplos
  del agente y el dueño debe continuar. Conviene vincular la selección a la
  última oferta mostrada; si el importe corresponde a más de una combinación,
  pedir que indique las plataformas antes de avanzar.
- **Selección final:** C109 consulta Netflix y Disney, luego elige «La de
  Netflix por fa / Como sería?». Recibe otra vez la oferta de Netflix antes del
  proceso. Debe recordarse lo ya cotizado y distinguir elegir de pedir otro precio.
- **Consulta múltiple incompleta:** C076 pregunta por YouTube Premium y Shamel
  TV en renglones separados. El agente solo cotiza YouTube y continúa con el
  proceso. C008 también pregunta por Win, Netflix y otra opción y recibe ejemplos
  genéricos. Una plataforma no identificada no debe desaparecer del pedido.
- **Disponibilidad:** en C076 el dueño informa después que YouTube está agotado.
  No hay una instantánea de stock a la hora exacta de la oferta, así que el corte
  no demuestra que el stock ya fuera cero al cotizar. Conviene consultar stock
  por plan antes de afirmar disponibilidad y pasar al proceso de compra.

### 5. Priorizar soporte y códigos sin reiniciar la espera

C022 esperó aproximadamente 101 minutos desde la solicitud explícita de ayuda
hasta la primera respuesta humana; C033, unos 88 minutos desde su primera imagen.
C105 tuvo varias rondas de códigos y ayuda de acceso durante el día. Estos son
casos de atención humana, no permisos para responder con precios ni generar
códigos inventados.

La cola actual de pendientes identifica el **último** entrante y ordena por su
fecha. Un nuevo «hola» o «sigo esperando» puede desplazar hacia atrás a quien ya
estaba pendiente. Para una atención por orden de llegada conviene conservar la
hora del primer mensaje no atendido del episodio y actualizar solo la vista
previa, con prioridad de códigos y soportes.

La detección orientativa de último turno del corte genera 12 candidatos: al
menos 10 terminan en agradecimiento, confirmación o sticker después de atención.
C026 requiere contexto para saber si «ya miré» cierra el soporte; C071 tiene una
imagen nueva enviada 26 segundos antes del corte. No se presenta como un soporte
abandonado. Este cálculo no sustituye a la cola real de 30 días ni incorpora
sus marcas manuales de «atendido».

Conviene reconocer cierres como «ya pude», «listo muchas gracias» y agradecimientos
con nombre/emoji, sin cerrar consultas que todavía contengan una pregunta o
un problema. Para el operador conviene ofrecer indicaciones breves, un paso por
turno, y tiempos verificables. Reproches, insultos o afirmaciones no comprobadas
sobre bloqueos de plataformas no son ejemplos para el aprendizaje del bot.

### 6. Unificar el saludo horario y filtrar avisos de sistema

C003/C057/C080/C094 reciben una cotización inicial sin saludo; otros casos
reciben «Hola» genérico. La regla de saludo horario existe, pero la evidencia
muestra que no gobierna todos los caminos. Debe aplicarse al primer saliente
comercial elegible independientemente de qué plataforma se cotice, sin repetirlo.

Los avisos C028/C061, «Tu IA aprendió cosas nuevas», generan hilos y despachos
como si fueran personas. Deben identificarse con metadatos confiables del remitente
de sistema y excluirse de prospectos, pendientes y aprendizaje. El texto por sí
solo no debe ser el único criterio para descartar un mensaje real.

## Comprobación del clasificador vigente

Se ejecutaron **19 sondas sin envío** importando `app.commercial_guard` desde
el contenedor del agente activo. El perfil de prueba utiliza respuestas rápidas
mínimas y el marcador procedimental; no reproduce toda la memoria de un cliente.

Se reproducen 16 discrepancias: 4 aceptaciones, 9 solicitudes de pago, 2 alias
y el pago ya realizado escrito con «hize». Tres controles sí funcionan:
«si me interesa» lleva a proceso, «forma de pago» lleva a pago y
«no puedo entrar a Netflix» mantiene silencio con handoff. Esto comprueba las
lagunas del clasificador; no es una evaluación de entrega real por WhatsApp.

## Configuración y límites de la conclusión

- Al consultar la configuración el agente global está encendido con rol
  `asistente_comercial`. En los 105 chats comerciales, al corte, 19 mantienen
  IA encendida; 69 tienen motivo `modelo`, 7 `soporte`, 5 `manual_reply` y
  5 `cliente`. Es el estado actual, no un conteo de decisiones erróneas hoy:
  incluye pausas antiguas y escalados correctos después del pago.
- El catálogo aprobado mantiene por 30 días: Netflix 15.000, Disney 12.000,
  Prime Video 9.000, HBO/Max 9.000, Paramount 12.000, Crunchyroll 9.000,
  Vix 9.000 y YouTube 11.000 COP. Ofertas humanas de otro importe o productos
  sin ficha vigente no se convierten en precios generales.
- C078 reproduce el incidente de «Disney +» a las 11:29, anterior a la publicación
  del arreglo de 1.10.84. No se presenta como una regresión posterior. El día
  incluye varias versiones; la salud consultada al revisar es 1.10.85.
- El análisis automático del día 7 ya terminó: 81 chats elegibles, 12 muestras
  y 0 propuestas guardadas. Su resumen menciona patrones, pero eso no significa
  que existan reglas aprobadas. El análisis automático del día 8 corresponde
  al siguiente ciclo nocturno; esta revisión manual no lo ejecuta ni lo sustituye.

Las decisiones activas continúan documentadas en
[el árbol de conversaciones](ARBOL-DECISIONES-CONVERSACIONES.md).
Este informe no registra nuevas activaciones, envíos, tarifas o reglas aprobadas.
