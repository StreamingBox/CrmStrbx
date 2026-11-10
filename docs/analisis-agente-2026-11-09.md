# Revisión de atención — 9 de noviembre de 2026

## Alcance y método

Corte parcial de **00:00 a 21:08:19 de America/Bogota**, del 9 de noviembre
de 2026. Se seleccionó la fecha de WhatsApp (`wa_timestamp`) y, solo si falta,
la fecha de registro (`created_at`). Se leyeron textos y metadatos del día;
no se interpretaron imágenes, audios o documentos ni conversaciones anteriores.

La lectura se hizo en una transacción de solo lectura, limitada a la organización
del propietario. La evidencia se depuró dentro de la VPS: nombres de las fichas,
teléfonos, correos, enlaces, entregas y datos de acceso se omitieron o sustituyeron.
Las referencias Cxxx son seudónimos de este corte. Los archivos temporales de
consulta y evidencia se eliminan al terminar; este documento conserva ejemplos
breves sin identificadores de clientes.

No se ejecutó el Laboratorio ni se llamó a la API de IA del CRM. Las 11 sondas
descritas abajo ejecutaron únicamente funciones del clasificador en la imagen
activa, con perfiles sintéticos, sin envíos a clientes.

## Volumen y exclusiones

- Se registraron **63 chats individuales y 592 mensajes** en el día.
- Se excluyeron 5 chats personales o de revendedores, con 81 mensajes.
- Los **78 grupos y 3.652 mensajes** solo se contaron con agregación SQL;
  su contenido no se leyó.
- De los 58 chats restantes, se retiraron los avisos de sistema C012/C033
  («Tu IA aprendió cosas nuevas», un mensaje cada uno) y C054, una consulta por
  otra persona sin intención comercial identificable, con dos mensajes.

La revisión comercial queda en **55 chats y 507 mensajes**:

| Línea | Chats | Entrantes | Humanos | Automáticos | Chats con algún automático |
|---|---:|---:|---:|---:|---:|
| WhatsApp 2 | 22 | 104 | 75 | 14 | 9 |
| WhatsApp 4 | 32 | 182 | 94 | 31 | 19 |
| WhatsApp principal | 1 | 3 | 4 | 0 | 0 |
| **Total** | **55** | **289** | **173** | **45** | **28** |

Los automáticos fueron: 18 saludos/preguntas, 13 ofertas individuales, 2
cotizaciones de combo, 1 listado de ejemplos de combos, 2 mensajes de proceso,
2 de pago y 7 avisos de ausencia. Este conteo no representa ventas cerradas.
En el conjunto seleccionado hay 504 mensajes `delivered` y 3 `sent`; no hay
mensajes con estado `failed`. Es el estado registrado por el CRM, no una
confirmación independiente de recepción o lectura en el teléfono.

## Qué funcionó

- C014 recorre oferta de Netflix → aceptación → proceso → solicitud de
  DaviPlata → medios de pago. La validación y entrega posterior la hizo el dueño.
- C001 cotiza Disney + Netflix a **27.000 COP**; C029 cotiza Netflix + Prime
  a **24.000 COP**. Ambos importes coinciden con las tarifas aprobadas.
- C059 reconoce «Disney +» y cotiza Disney, consistente con el arreglo de
  1.10.84. No aparece la confusión anterior de ese nombre con un combo incompleto.
- En los reportes explícitos de soporte leídos no se observó una oferta de
  plataforma como respuesta automática. C005/C045/C046/C056 conservaron la
  atención humana; los avisos de ausencia son una automatización aparte.

## Mejoras prioritarias

### 1. Completar solicitudes de pago y aceptación con contexto

Persisten huecos señalados en [la revisión del 8 de noviembre](analisis-agente-2026-11-08.md):

| Caso | Mensaje después de cotizar | Comportamiento esperado |
|---|---|---|
| C002 | «A este número» | Reconocer la consulta de destino de pago en contexto; usar el medio aprobado |
| C006 | «Donde te mando» | Enviar `/pago` una sola vez |
| C019 | «Si me reagalas 1 porfa» | Reconocer aceptación y enviar `/proceso` |
| C042 | «Deme una» | Enviar `/proceso` |

Las cuatro frases fallan en sondas del clasificador vigente y terminan en
silencio con handoff. No hace falta una respuesta abierta del modelo para
resolverlas: se pueden ampliar las condiciones que seleccionan plantillas
aprobadas. «Número» o frases ambiguas deben seguir exigiendo una oferta/proceso
previo; soporte, negaciones, comprobantes y deduplicación mantienen prioridad.

En C013 y C055 también aparece «Es seguro». Conviene aprobar una respuesta
breve de confianza, con hechos verificables, antes de automatizarla. Las
afirmaciones humanas sobre cantidad de clientes varían y no se convierten en
una promesa del bot. Se conserva el escalado actual mientras no exista esa
plantilla aprobada.

### 2. Resolver Paramount+ y cambios de combo a producto individual

- **C034:** «En la Paramount+» no obtiene cotización automática y el dueño
  responde con el precio. `_unresolved_plus_combo` solo exceptúa el signo de
  Disney+; Paramount+ cae en combo incompleto. La sonda reproduce ese handoff.
- **C044:** «Paramoun» no se identifica como Paramount. La sonda mantiene
  silencio; conviene añadir ese alias específico, conservando coincidencias
  de palabra y el precio del catálogo.
- **C029:** después de cotizar Netflix + Prime, el cliente dice «Y solo
  Amazon / Por el momento». El dueño tiene que informar el precio individual.
  La sonda reproduce el silencio: la deduplicación interpreta que Prime ya
  quedó cotizado dentro del combo. Debe comparar la combinación exacta y
  reconocer que pasar de dos productos a uno es una nueva cotización.

Estos son cambios concretos pendientes. La deduplicación sigue siendo necesaria
cuando se repite la misma combinación con la misma duración.

### 3. Mostrar por qué no hubo despacho y facilitar retomar pendientes

El modo **No disponible** se activó a las **00:06:12** y se desactivó a las
**09:10:55**. Por diseño, los entrantes previos a `resumed_at` no se despachan
automáticamente al volver. Esto explica que C022 (Disney a las 07:03) y C040
(Netflix a las 09:08) conserven el aviso de ausencia sin cotización posterior.

Pero C028 (Netflix, 13:25), C038 (paquetes, 10:24) y C057 (Prime, 13:27)
son posteriores al regreso y **no tienen despachos del día registrados**. C057
sí recibió saludo de Marketplace: ese saludo es independiente del agente y
no demuestra que el agente comercial estuviera habilitado.

La configuración actual muestra el agente encendido y una actualización a las
**15:03:10**; los despachos del día empiezan después. Es compatible con una
activación tardía, pero `updated_at` no registra qué campo se modificó ni quién
lo cambió. No permite afirmar retrospectivamente que esa fue la única causa.

Propuesta: registrar motivo y hora de cada descarte/no despacho, y una bitácora
de encendidos, pausas y reactivaciones. Al regresar, presentar una bandeja de
consultas recibidas durante la ausencia con acción explícita para retomarlas,
respetando exclusiones y respuestas humanas ya realizadas. Evitar reproducir
automáticamente todo el atraso.

Como revisión manual, hay ocho consultas comerciales cuyo pedido actual no
recibe una respuesta sustantiva en el corte: **C003, C022, C028, C038, C040,
C043, C050 y C053**. Incluyen Spotify sin tarifa aprobada y pedidos recibidos
durante ausencia; no son ocho fallos del transporte ni el total oficial de la
cola de pendientes de 30 días.

### 4. Separar fallos del clasificador de problemas de contexto o intervención

C055 escribe «Me interesa» después de la oferta de Netflix; el turno sí figura
entregado al agente y el dueño termina enviando el proceso. La sonda de esa
frase con contexto de oferta **sí funciona**, a diferencia de «Deme una».
Ampliar sinónimos no explica ese caso: hay que correlacionar el contexto usado,
la decisión y cualquier intervención o reactivación manual.

También hay respuestas automáticas posteriores a mensajes humanos en C039 y
C042. Los datos actuales no distinguen una reactivación voluntaria de un turno
que seguía en curso. Conviene registrar actor/hora/motivo y comprobar el estado
del chat inmediatamente antes del envío. No se concluye que toda respuesta
posterior a un humano sea un error.

### 5. Completar el catálogo y conservar precios autorizados

- C003 y C053 preguntan Spotify; C050 solicita la opción de un mes. Actualmente
  **no existe tarifa ni respuesta rápida `/spotify`**. El silencio/handoff evita
  inventar precios. Para cotizarlo hace falta configurar precio, duración y
  plantilla aprobados; no se extraen de una conversación aislada.
- C061 pide varias plataformas e incluye DirecTV, que el operador informa
  agotada. Falta una respuesta segura de disponibilidad para productos sin
  oferta vigente; no se comprobó el stock histórico mediante la API de ventas.
- En C061 el dueño ofrece Disney + Prime por **19.000**, frente a los **21.000**
  que suma el catálogo vigente. Esa oferta no se convierte en tarifa general ni
  en descuento automático.
- El saludo inicial sigue siendo desigual: C014 incluye buenas tardes antes
  del precio, C002 comienza directamente con Netflix y C019 usa «Hola» aunque
  ya son las 19:09. El saludo por hora debe aplicarse al primer saliente
  comercial elegible por todos los caminos, sin duplicarlo.

### 6. Reducir fricción en soporte y códigos sin cambiar el silencio comercial

C031 tiene solicitudes repetidas de código; C056 muestra confusión entre dos
cuentas y después un código que no funciona. En C049 el cliente no sabe dónde
encontrar el ID y la atención se extiende con capturas y audios.

Propuestas para asistir al operador: mostrar las suscripciones vinculadas al
chat, exigir elección cuando haya varias, indicar claramente si se necesita el
ID de suscripción o el código del TV, y mantener una sola consulta de código en
curso por solicitud/cuenta. Una captura nueva no confirma por sí sola que haya
que reemplazar una cuenta ni que pueda saltarse una limitación de la plataforma.

Se conserva la regla del propietario: **un problema de acceso es soporte y no
dispara ofertas**. Las ayudas de soporte al operador no autorizan que el bot
empiece a responder esos casos por su cuenta.

### 7. Retirar avisos de sistema de prospectos y aprendizaje

C012/C033 vuelven a aparecer como chats por «Tu IA aprendió cosas nuevas».
Es una repetición del hallazgo de ayer. Deben filtrarse usando identidad o
metadatos confiables del remitente de sistema; no descartar un mensaje de una
persona únicamente por coincidir con ese texto.

## Tiempo de respuesta y estado operativo

Los **38 automáticos comerciales distintos del aviso de ausencia** tienen
mediana de **11 segundos** y percentil 90 de **14 segundos** desde el último
entrante anterior. Son tiempos entre registros de mensajes, no una medición
de entrega al teléfono o latencia del proveedor de IA.

Solo uno supera 30 segundos: **C029**, con **256 segundos**. Su entrante se
guardó un segundo después de la fecha de WhatsApp, pero el despacho se creó
unos 251 segundos después del mensaje; el saliente aparece cinco segundos
después de crear ese despacho. El retraso de ese caso es previo al despacho,
y por sí solo no acredita saturación de la base ni lentitud de generación.

Entre los 58 chats inicialmente elegibles, se registran 56 despachos entregados
y 4 descartados del día; no hay despachos caducados a humano por fallo en esa
selección. «Entregado» significa que el servicio del agente aceptó el turno,
no que el cliente haya recibido una respuesta útil.

## Sondas del clasificador activo

Se ejecutaron 11 sondas sin LLM ni WhatsApp:

- **7 discrepancias reproducidas:** «A este número», «Donde te mando», «Deme
  una», «Si me reagalas 1 porfa», «En la Paramount+», «Paramoun» y pasar de
  Netflix + Prime a «Y solo Amazon / Por el momento».
- **4 controles correctos:** «Me interesa» después de oferta → proceso;
  «Disney +» → oferta; «Mi cuenta de Disney me saco» → silencio con handoff;
  «Número de nequi» después de oferta → pago con handoff.

Estas pruebas usan contexto sintético mínimo y prueban condiciones del
clasificador, no toda la memoria ni las intervenciones de cada chat real.

## Configuración, aprendizaje y seguimiento

El CRM consultado responde saludable con versión **1.10.86**. La configuración
comercial está encendida. El catálogo vigente conserva por 30 días: Netflix
15.000, Disney 12.000, Prime 9.000, HBO/Max 9.000, Paramount 12.000,
Crunchyroll 9.000, Vix 9.000 y YouTube 11.000 COP.

El análisis automático del día **8** terminó con **105 chats elegibles,
12 muestras y 0 propuestas guardadas**. Aunque su resumen menciona patrones,
eso no significa que haya nuevas reglas activadas. Las ramas fijas de precios,
pagos y soporte requieren el cambio correspondiente en código y en
[el registro canónico](ARBOL-DECISIONES-CONVERSACIONES.md).

Orden recomendado para la siguiente implementación:

1. Las siete discrepancias reproducidas de pago, aceptación, Paramount y cambio
   de combo a producto individual.
2. Motivos de no despacho y retomada controlada de consultas pendientes.
3. Contexto y auditoría al alternar entre humano e IA; saludo uniforme.
4. Configuración comercial pendiente, asistencia de códigos y filtro de sistema.

Este cambio publica únicamente el análisis. No modifica reglas, tarifas,
estados de clientes, mensajes ni configuración operativa.

## Seguimiento autorizado — versión 1.10.87

Tras este informe, el propietario solicita implementar todo y confirma Spotify
a **10.000 COP por 30 días**. La implementación incorpora las siete condiciones
reproducidas, confianza/disponibilidad con plantillas, contexto reciente vigente,
bitácora visible, retomada explícita de pendientes y ayuda de suscripciones/códigos.
Los cambios y excepciones se registran en el árbol canónico. La configuración
aprobada se aplica con `scripts/configure-attention-2026-11-09.ts --apply`.

Se verifican 1.635 pruebas del CRM, TypeScript y ESLint, más 44 comprobaciones de
la imagen del agente. Las consultas y entregas reales de códigos no se ejecutan
para probar el despliegue; el bloqueo entre pestañas no sustituye la autorización
ni los límites que aplica la API de Streaming Box entre dispositivos diferentes.
