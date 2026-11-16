# Revisión del histórico para mejorar el agente — 15 de noviembre de 2026

## Alcance y estado

Corte: **15/11/2026, 18:54:19, America/Bogota**. Se recorrieron mediante
consultas de solo lectura **37.829 mensajes de 1.837 chats comerciales con
mensajes**, asociados a 1.734 fichas. Existe otro chat comercial vacío.
El histórico almacenado abarca del 12 de junio al 15 de noviembre de 2026.

El barrido automático cubrió todas esas filas. La revisión cualitativa examinó
fragmentos por tema, episodios recientes y casos problemáticos; no equivale a
una lectura humana individual de cada mensaje. No se interpretó el contenido
de imágenes, audios, videos o documentos ni se consultó historial que solo esté
en los teléfonos. Los seudónimos Cxxxxxxxx identifican hilos, no personas.

Para mejorar el agente de clientes se excluyó el contenido de 146 grupos
(98.568 mensajes), 39 chats personales o de revendedores (3.671 mensajes),
2 chats de sistema (36 mensajes) y 32 chats del Laboratorio (160 mensajes).
Esos registros solo se contaron. Las exclusiones usan su clasificación actual.

Producción responde saludable con **1.10.97**. El clasificador comercial activo
coincide con el archivo local `deploy/vps/crm/commercial_guard.py`, SHA-256
`b902f3af127fe98773f8505d87b0f5a3a90909cc9d96db98fa7b7575783ba67e`.
Se contrastaron casos con funciones puras del clasificador y el perfil vigente;
las sondas que fuerzan stock disponible son simulaciones locales, no cambios
de configuración. No envían mensajes, no consultan un LLM y no venden cuentas.

**Resultado inicial:** diagnóstico y propuestas. Tras la instrucción del
propietario, se implementó el primer grupo de correcciones de atención y se
publicó en el agente `2.0.2-strbx-commercial.15`; el alcance y los pendientes
se detallan al final. El [árbol canónico](ARBOL-DECISIONES-CONVERSACIONES.md)
registra las reglas activas.

## Qué volumen conviene atender

| Línea | Chats con mensajes | Entrantes | Salientes humanos | Automáticos |
|---|---:|---:|---:|---:|
| WhatsApp 4 | 1.085 | 13.451 | 10.738 | 401 |
| WhatsApp 2 | 714 | 6.964 | 5.402 | 424 |
| WhatsApp principal | 38 | 241 | 170 | 38 |
| Total | **1.837** | **20.656** | **16.310** | **863** |

Del 11 al 15 de noviembre hay **268 chats activos y 3.599 mensajes**:
1.949 entrantes, 1.455 salientes humanos y 195 automáticos. Estos últimos
incluyen 69 cotizaciones, 57 avisos de ausencia, 42 saludos, 16 medios de pago,
10 procesos y otro mensaje. Son categorías heurísticas; no equivalen a ventas
ni resoluciones. Los mensajes anteriores a la puesta en marcha del agente no
sirven para calcular su cobertura actual.

| Tema en los entrantes del histórico | Mensajes candidatos | Chats |
|---|---:|---:|
| Disponibilidad/consulta inicial | 1.277 | 818 |
| Códigos/verificación/hogar | 799 | 386 |
| Dispositivos/pantallas/instalación | 572 | 342 |
| Acceso/soporte | 483 | 313 |
| Medios de pago | 427 | 315 |
| Combos | 265 | 180 |
| Características/contenido | 237 | 168 |
| Garantía | 97 | 75 |
| Renovación/vencimiento | 77 | 59 |
| Pago reportado | 61 | 51 |

Las categorías se solapan y admiten falsos positivos; no deben sumarse como
clientes ni incidencias distintas. Hay también **307 audios entrantes en 135
chats**. Su contenido no se conoce por este análisis.

## Cambios prioritarios en las reglas

### 1. Disney: conservar Premium y descartar la modalidad que no vendemos

**Cebee39d9, 15/11, 18:48:** «Tienes Disney sin ESPN» recibe automáticamente
la oferta genérica de Disney por 12.000 COP. La sonda reproduce ese resultado.
El clasificador reconoce la marca y pierde la condición «sin ESPN».

El propietario aclaró durante esta revisión: **Disney sin ESPN es Estándar y
no se va a ofrecer**. Esta es una instrucción comercial del negocio; no se
infiere del historial ni se convierte en una afirmación sobre el catálogo
actual de Disney en cada país.

Regla a implementar: «Disney Estándar», «Disney sin ESPN» y variantes explícitas
de esa modalidad no reciben precio ni una sustitución automática por Premium.
El caso queda para el dueño en silencio, respetando la prohibición de avisos
de disponibilidad o revisión al cliente. El catálogo comercial conserva solo
la modalidad Premium aprobada. Una pregunta sobre prestaciones debe responder
solo con una ficha aprobada, o escalar.

En sentido contrario, **Cebddfb4b, 15/11, 18:43**, pide «Una de Disney premium».
La sonda escala porque `premium` se interpreta como detalle no configurado,
aunque el inventario ya identifica el producto Disney Premium. Conviene
registrar explícitamente ese alias de modalidad: cotizar Premium si existe
stock, sin habilitar por ello Estándar ni prometer otras características.

### 2. Unificar el reconocimiento de soporte entre CRM y clasificador

La sonda **«No me abre Disney»** devuelve el precio de Disney con stock
simulado disponible. `SUPPORT_ISSUE` reconoce «no abre», pero no esa variante
con «me» intercalado; el mensaje tampoco contiene «mi cuenta» que lo proteja
por otra rama. **La barrera del CRM sí reconoce esa frase**: el patrón
`technicalIssue` de `src/server/bot/support-intent.ts` admite «no me abre» y
se consulta en la ingesta. Por tanto, la sonda aislada acredita una divergencia
entre capas, no que el CRM vaya a enviar ese precio ni un incidente completo.

El histórico contiene 28 mensajes con variantes «no me abre/sirve/funciona/
carga/ingresa». **Cf67214f6, 12/11:** «mi pantalla no me abre»;
**Cfc27f354, 12/11:** «no me sirve la cuenta»;
**C68222fb5, 13/11:** un enlace «no me carga en el teléfono».
Esos ejemplos reciben atención humana; no prueban que cada uno haya sido
mal clasificado. Sí aportan vocabulario real para regresiones.

Propuesta de prevención: alinear los dos reconocedores mediante casos
compartidos de negación, acceso y funcionamiento con pronombres. Mantener
la barrera existente del CRM y soporte antes de cualquier oferta. No
presentar esta protección ya implementada como una capacidad nueva pendiente.

### 3. Completar pedidos escritos por partes sin perder productos

**C7ebd994f, 12/11, 20:23:** el cliente escribe por separado «precio de disnet»,
«Prime», «Netflix» y «Y max». La sonda del bloque con stock simulado disponible
devuelve **Prime + Netflix + Max por 33.000**, omitiendo Disney.
La conversación real fue atendida por una persona; el resultado defectuoso
corresponde a la sonda del clasificador actual.

Propuesta: conservar el pedido completo por turno, reconocer el alias concreto
`disnet` y detectar cualquier fragmento de producto que quede sin resolver.
Si falta una identidad, no cotizar un subconjunto como si fuese el total.
«De cada una porfa» requiere conservar cuáles y cuántas se habían elegido.

La sonda **«Disney o Netflix»** también suma ambos productos como combo.
Es una prueba sintética: distinguir comparación/alternativas de compra
conjunta antes de calcular. No se observó ese texto exacto como incidencia
en los fragmentos revisados.

### 4. Reconocer aceptación natural y conservar el pedido al avanzar

**Cebddfb4b, 15/11, 18:48:** después de cotizar Disney, «Si me la regalas por
favor» exige que el operador envíe `/proceso`. La sonda con la misma oferta
previa termina en handoff. **Ceb9fedaf** usa «Si porfa me regalas una»;
**Cb19c1c41** dice «Me vendes una» después del contexto de compra.

Propuesta: ampliar aceptaciones con pronombres y expresiones comunes,
exigiendo una oferta vigente y sin condiciones nuevas. Un «sí» tras una
pregunta entre dos opciones sigue siendo ambiguo. Negaciones, soporte,
comprobantes, cantidades distintas y pagos tienen prioridad.

## Capacidades que reducirían trabajo manual

### 5. Guardar pedido, cotización y condiciones antes del cobro

**C7ebd994f** vuelve a requerir «Qué plataforma?» después del comprobante;
el cliente concreta Disney y Max. **Cf8adce99, 14/11**, recibe una oferta
manual de Netflix + Disney por 26.000, diferente del total de catálogo de
27.000. Otros chats contienen precios manuales de 14.000 para Netflix o
11.000 para Disney.

Esos mensajes no autorizan cambios generales de tarifa. Crear un pedido
pendiente ligado a conversación y línea con productos, modalidad, cantidades,
duración, importe cotizado, origen de la tarifa y fecha de validez. Una oferta
especial del operador necesita confirmación explícita en el pedido; el agente
debe respetarla al retomar ese caso sin convertirla en tarifa para otros chats.

Antes del pago, una ficha aprobada puede aclarar uso en un dispositivo y
condiciones de entrega para evitar fricción posterior. **C29581488, 05/11**,
objeta que quería alternar TV y tablet y pide conocer las condiciones antes
de comprar. No se deducen garantías ni permisos nuevos de respuestas aisladas.

Este pedido también es requisito para la entrega automática solicitada antes:
validar nombre completo del pagador confirmado en ese pedido, monto exacto,
fecha y una sola coincidencia; reservar el pago una sola vez y entregar por
el chat/línea original. Un alias de WhatsApp no acredita el nombre del
pagador. La captura y «ya pagué» no acreditan el abono. No consta una prueba
integral de esa entrega automática dentro de esta auditoría.

### 6. Preparar soporte y códigos con contexto, sin repetir preguntas

Por volumen, esta capacidad tiene más alcance potencial que añadir saludos.
**C4ef7b8a1, 15/11** ya tiene imagen y contexto antes de recibir otra petición
de foto; no se interpretó si la imagen mostraba el error, por lo que la
repetición no se considera automáticamente incorrecta.
**Ceb9fedaf** recibe un código inválido y el operador indica que llegaron cuatro.
**C95d542c6** mezcla correos y un dato de hace cuatro días.
**C68222fb5** confunde la consulta del código del TV con el código enviado
al correo. Son pasos diferentes.

Propuesta: mostrar al operador y al agente el producto, suscripción, última
entrega, dispositivo y estado de la solicitud. Pedir solo la información que
falta, una pregunta a la vez; distinguir ID de suscripción, código del TV y
código de acceso. Una solicitud en curso debe impedir duplicados y marcar
qué resultado es el más reciente, sin reutilizar códigos viejos.

Automatizar respuestas de soporte o consultas de códigos exige una ampliación
específica del flujo y sus permisos; este análisis no habilita envíos de
credenciales, reemplazos ni instrucciones de soporte por coincidencias amplias.
La excepción administrativa de códigos Disney no cambia las reglas al cliente.

### 7. Explicar las pausas al operador y retomar pendientes elegibles

Al consultar el estado hay 811 chats comerciales con IA deshabilitada y
1.027 con IA habilitada sin handoff. Los primeros incluyen 226 con intervención
manual, 330 con motivo `modelo`, 173 con motivo `cliente` y 81 de soporte.
Uno de los 811 chats está deshabilitado sin motivo. Son estados actuales, no
pruebas de errores históricos ni instrucciones para reactivar en bloque.

El 15/11 el modo ausencia terminó a las **12:45:30**. El histórico registra
10 eventos `agent_disabled` ese día. **C31e74ce2** solo tiene aviso de ausencia;
**C906dc7f8/C74c3f3bf** consultan YouTube por la tarde y no tienen respuesta
registrada al corte. El perfil actual no confirma stock de YouTube y su
producto no tiene correspondencia en el sincronizador: esa falta de
confirmación es distinta de un fallo de reconocimiento de la palabra YouTube.

El barrido encuentra 105 últimos turnos con señal temática sin un saliente
sustantivo posterior. Algunos son cierres como «ya ingresó correctamente».
No equivalen a 105 clientes abandonados. Priorizar mensajes realmente
pendientes y mostrar motivo concreto: ausencia, intervención humana, soporte,
stock no confirmado, selección ambigua, agente apagado o fallo de despacho.
Al volver, permitir revisar y retomar únicamente los elegibles; conservar las
pausas deliberadas y no reproducir todo el histórico.

La latencia observada de respuestas automáticas tiene mediana de 12 segundos
y percentil 90 de 15 segundos entre primer entrante del bloque y siguiente
saliente sustantivo exitoso registrado. Excluye ausencia y esperas mayores
de 24 horas; no mide entrega en el teléfono ni resolución.

### 8. Aprender respuestas útiles con aprobación, no más escalados genéricos

El aprendizaje diario tiene ejecuciones completadas hasta el 14/11. Hay
**26 propuestas pendientes: 19 de handoff y 7 de respuesta rápida; ninguna
aprobada**. Por tanto, generar propuestas no implica que el agente ya las use.

Una propuesta asocia «será que me pude vender» a `/confianza`, aunque pedir
una compra no es preguntar por confiabilidad. Conviene revisar esa propuesta
y su evidencia antes de aprobarla. No activar las 26 en bloque.

Priorizar ejemplos reales de aceptaciones, selección de productos y preguntas
de condiciones con respuesta aprobada. Mantener las ramas comerciales fijas
en código; no enseñar precios históricos, excepciones, instrucciones sensibles
ni tono hostil como conocimiento del agente. **Ca2b602e1, 13/11**, muestra
fricción ante un reclamo; las respuestas aprobadas deberían pedir datos y
explicar el siguiente paso con trato neutral.

Una transcripción opcional de audios para el operador puede reducir el trabajo
de pedir que escriban. Requiere presupuesto, límites y un recorrido aprobado;
el texto actual no permite validar lo que contienen los 307 audios.

## Qué ya funciona y no es una propuesta pendiente

**Cfcb920f4, 15/11:** saludo → Netflix + Disney a 27.000 → cambio a solo Disney
a 12.000 → aceptación → proceso. El histórico registra el recorrido automático.
Los medios de pago y la entrega posterior fueron del operador.
Catálogo, sumas de combos, alias `hbomax`, cantidades independientes, prioridad
de comprobantes y stock vigente ya tienen implementación. La auditoría anterior
del 11/11 conserva propuestas que luego se incorporaron; no deben presentarse
como funcionalidades todavía ausentes.

En el momento de la lectura, la fuente verificaba unidades de Netflix,
Disney Premium, Max, Paramount, Crunchyroll y Vix; Prime y Spotify tenían cero.
YouTube no tenía una correspondencia confirmada. Son datos transitorios, no
una actualización permanente de disponibilidad ni una autorización para
cotizar sin stock. Se conserva el escalado silencioso solicitado por el dueño.

## Estado de implementación

Se publicó la primera prioridad del análisis: no ofrecer Disney Estándar/sin
ESPN ni sustituirlo por Premium; mantener la cotización Disney aprobada con
stock confirmado; reconocer `disnet`; escalar «Disney o Netflix» como elección;
y aceptar «me la regalas» solo si sigue a una cotización válida. El árbol
canónico conserva los disparadores y el comportamiento.

Quedan como trabajo separado: guardar selección y precio confirmado por chat,
fichas de condiciones y contexto de soporte/códigos, completar la entrega tras
pago verificado con deduplicación, y mejorar las vistas de pausas y el proceso
de revisión del aprendizaje. No se modificó la entrega automática de cuentas
desde el correo ni las reglas de pago.

La auditoría incluye perfiles y ejemplos anonimizados para documentar hallazgos;
no contiene contraseñas ni códigos de acceso.
