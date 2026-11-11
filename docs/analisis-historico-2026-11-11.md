# Auditoría general del histórico de atención — 11 de noviembre de 2026

## Alcance y método

Corte de la consulta: **11/11/2026, 10:35:38, America/Bogota**. Se procesó
todo el histórico almacenado de WhatsApp de la organización del propietario,
con una conexión y una transacción de solo lectura. La fecha del mensaje usa
`wa_timestamp` y, cuando falta o resulta inválida, `created_at`.

Se revisaron **34.166 mensajes de 1.721 conversaciones con mensajes**, asociadas
a **1.628 fichas de contacto**, entre el **12 de junio y el 11 de noviembre de
2026**. Hay además una conversación comercial sin mensajes. Las fichas no son
necesariamente personas únicas: una misma persona puede escribir a varias líneas
y pueden existir identidades de WhatsApp pendientes de conciliación.

El barrido automático recorrió todas esas filas con criterios temáticos
reproducibles; la revisión cualitativa examinó fragmentos seleccionados por tema
y casos problemáticos. No equivale a una lectura humana integral de cada mensaje
ni a todo el historial que pudiera permanecer exclusivamente en los teléfonos.
No se interpretaron imágenes, audios, videos ni documentos.

Se excluyeron del contenido revisado:

- **146 grupos y 79.275 mensajes**, contados únicamente mediante agregación.
- **39 chats y 3.292 mensajes** marcados como personales o revendedores,
  contando una sola vez los dos chats que tienen ambas condiciones.
- **2 chats de sistema y 36 mensajes**.
- **32 conversaciones del Laboratorio y 160 mensajes**.

Las exclusiones respetan las clasificaciones actuales; algunos mensajes de
proveedores/reventa sin etiqueta permanecen en el universo y se distinguen al
examinar su contexto. Un estado actual de pausa o handoff no acredita cuál era
el estado cuando se escribió un mensaje antiguo.

Los identificadores Cxxxxxxxx son seudónimos derivados del ID del hilo. Se
depuraron fragmentos dentro de la VPS y los ejemplos del documento se eligieron
manualmente. No se conservan teléfonos, nombres, correos, credenciales ni
transcripciones completas en el repositorio. La depuración automática es
heurística: los fragmentos temporales necesitan revisión antes de compartirlos.

Carril exento: auditoría, documentación y herramienta de lectura sin cambios
de comportamiento del producto. La herramienta reproducible es
[`scripts/audit-conversation-history.ts`](../scripts/audit-conversation-history.ts).
Por defecto devuelve agregados; `--evidence` habilita fragmentos para revisión
privada. No llama al proveedor de IA, no ejecuta el Laboratorio, no escribe
reglas, no modifica conversaciones y no envía mensajes. Esta revisión no genera
consumo en la API de IA del CRM ni altera el análisis diario del día anterior.

## Volumen y temas observados

| Línea | Chats con mensajes | Entrantes | Salientes humanos | Salientes marcados automáticos |
|---|---:|---:|---:|---:|
| WhatsApp 4 | 1.035 | 12.333 | 9.890 | 312 |
| WhatsApp 2 | 651 | 6.117 | 4.777 | 330 |
| WhatsApp principal | 35 | 222 | 149 | 36 |
| **Total** | **1.721** | **18.672** | **14.816** | **678** |

Los automáticos incluyen saludos y avisos de ausencia; no son 678 intervenciones
comerciales útiles ni ventas. Gran parte del histórico precede a la activación
del agente; su proporción sobre todo el histórico no mide fallos de cobertura.

| Tema detectado en entrantes | Mensajes candidatos | Chats |
|---|---:|---:|
| Disponibilidad o consulta inicial | 1.175 | 753 |
| Códigos, verificación u hogar | 701 | 342 |
| Dispositivos, instalación o pantallas | 504 | 309 |
| Problemas de acceso/soporte | 409 | 271 |
| Solicitudes o menciones de pago | 396 | 289 |
| Combos/paquetes | 241 | 161 |
| Contenido o características de plan | 213 | 147 |
| Garantía | 88 | 70 |
| Renovación/vencimiento | 65 | 48 |
| Pago reportado/comprobante | 55 | 46 |
| Cantidades o duraciones múltiples | 40 | 29 |
| Confianza | 30 | 25 |
| Consulta de entrega | 28 | 25 |
| Catálogo/listado de precios | 16 | 16 |

Son señales léxicas que pueden solaparse y producir falsos positivos: «cuentas
para hacer el pago» puede referirse a un medio bancario; «vence» puede hablar de
un código y «anuncio» de un error en pantalla. No se suman estas categorías como
incidencias distintas. También aparecen **271 audios entrantes en 120 chats**.

## Reglas y capacidades que conviene completar

### 1. Identificar toda la solicitud antes de elegir una respuesta

La regla vigente responde al reconocer una plataforma, aunque la pregunta sea
por otro atributo. Las sondas puras del código vigente reproducen:

| Solicitud | Resultado actual | Mejora propuesta |
|---|---|---|
| «Netflix para dos pantallas» | Ficha habitual de precio por 30 días sin resolver cantidad | Separar cantidad de cuentas de cantidad de dispositivos; cotizar cantidad válida o aclarar |
| «Netflix por tres meses» | Oferta de 30 días | Mantener la duración pedida; elegir modalidad aprobada o pasar al dueño |
| «Disney sirve en dos dispositivos?» | Precio de Disney | Responder compatibilidad/restricción configurada; no sustituirla por precio |
| «Netflix tiene la película ...?» | Precio de Netflix | No confirmar catálogo audiovisual sin fuente; dejar la consulta específica al dueño |

**C0137cdcc, 10/11:** «Cuánto la de dos pantallas» recibe una oferta humana
especial. Ese importe no autoriza descuento general. **C1e6496f7, 11/11:** pide
Spotify por tres meses; al corte solo hay aviso de ausencia. La sonda sintética
confirma que, si se evalúa como compra nueva, puede acabar en la ficha mensual.
Esto no demuestra que el bot haya enviado esa cotización en ese chat.

La guía de atención del propietario contempla multiplicar tarifas confirmadas
por cantidad y separar modalidades. Falta trasladar esa estructura al
clasificador: producto, modalidad, cantidad, duración y pregunta deben
identificarse antes de seleccionar la plantilla. Un término ambiguo como
«pantallas» requiere distinguir dos cuentas de usar una cuenta en dos equipos.
Nunca convertir una duración no configurada en una promesa de disponibilidad.

### 2. Completar alias y pedidos de combo

**Ceee5425b, 10/11, 23:19:** el cliente pide «combo de Netflix y hbomax»;
el automático devuelve ejemplos genéricos y vuelve a pedir aplicaciones.
La sonda reproduce la selección de `/combos` con una plantilla sintética:
el alias incorporado es «hbo max», y
«hbomax» no se reconoce con sus límites de palabra.

Propuesta: añadir ese alias a HBO/Max, conservar un pedido explícito con todos
sus componentes y responder el total de catálogo. Netflix + HBO/Max suma
**24.000 COP por 30 días** con las tarifas actuales. Si una parte no puede
identificarse o no tiene oferta aprobada, aclarar o escalar sin cotizar un
subconjunto como si fuera el pedido completo. Si pide valores «por separado y
en combo», presentar ambos sin descuentos implícitos.

La compra simple de Netflix + Disney y Netflix + Prime sí aparece funcionando
el 10/11. El cambio de combo a un solo producto ya se implementó en 1.10.87;
los casos anteriores que fallaron no acreditan que siga pendiente.

### 3. Responder el listado de plataformas con información vigente

**Ca5ab3dea, 10/11, 15:47:** después del saludo, «Cuáles tienes y precios»
queda sin saliente sustantivo registrado al corte. La sonda termina en handoff.
**C61050844, 07/11:** una consulta de plataformas disponibles requiere al dueño.

Propuesta: una respuesta `/catalogo` generada desde las plataformas activas y
tarifas aprobadas. Distinguir **configurada**, **en stock**, **agotada** y
**stock no confirmado**. Hoy el clasificador consulta tarifas, no inventario.
El catálogo configurado contiene nueve productos y no acredita por sí mismo
que existan cuentas disponibles en la API de ventas.

No aprender precios de mensajes históricos ni añadir productos porque alguien
los mencionó. Netflix/Disney/Prime, planes mensuales/trimestrales y versiones
Estándar/Premium deben conservar sus identidades.

### 4. Priorizar pago realizado sobre confianza o nueva oferta

La sonda «Ya pagué Netflix, ¿es seguro?» después de una oferta devuelve
`/confianza` sin handoff. La condición de confianza se evalúa antes de `PAID`.
Sin oferta previa la misma frase sí queda al dueño. Es un hueco reproducible
del orden de decisión, no una afirmación de que esa frase exacta ocurrió.

En el histórico, **C29860458, 07/11** anuncia comprobante y acaba recibiendo
saludo y precio; **C29f47b00, 07/11** habla del soporte enviado de Paramount
y recibe cotización antes de aclarar que ya pagó por otro canal. Son ejemplos
anteriores a 1.10.87, útiles como regresiones de prueba.

Propuesta: evaluar comprobantes, pago realizado y posventa antes que confianza,
oferta y saludo. Mantener al dueño como responsable de validar el pago y entregar.
Una captura, una cifra o la afirmación del cliente no acreditan un abono.

### 5. Añadir fichas comerciales de modalidad y preguntas frecuentes

**Cef47740d, 10/11:** pregunta por 4K, anuncios y versión de Disney y después
necesita aclarar si la oferta es Estándar o Premium. **C5c9569e6, 10/11:**
«¿El premium?» tras el precio. **Cd279a93c, 10/11:** pregunta si sirve para TV
después de recibir el pago. **C7218fa20, 08/11:** pide aclarar la garantía.

Priorizar respuestas aprobadas sobre:

- Modalidad exacta, anuncios y prestaciones verificadas de cada oferta.
- Compatibilidad e instalación según dispositivo y aplicación.
- Dispositivos autorizados y significado de «una pantalla» antes de pagar.
- Cobertura de garantía y forma de reportar una novedad, sin prometer reemplazo
  o compensación automáticos.
- Entrega después de validar el pago, sin prometer un plazo no configurado.

Los campos actuales del catálogo contienen nombre, alias, precio, duración y
activación; esas prestaciones no están estructuradas allí. Hay respuestas de
soporte como `/hogar`, `/enlace`, `/celular` y `/cerrarsesion`, pero no deben
empezar a enviarse automáticamente a posventa sin una autorización específica.

### 6. Mejorar posventa para el operador conservando sus guardas

El mayor volumen de preguntas especializadas aparece en códigos, acceso e
instalación. La prioridad comercial actual sigue siendo correcta: un problema
de una cuenta existente se atiende como soporte, no como intención de compra.

- **C44969f8a/C1c5b0ca2, 10/11:** solicitudes de código atendidas manualmente.
  Facilitar uso de las herramientas existentes: suscripción, plataforma,
  distinción ID/código del TV, consulta en curso y último resultado.
- **C47a1433f, 10/11:** pide conservar la cuenta al renovar. Mostrar al operador
  vencimiento, suscripción afectada, continuidad permitida y tarifa vigente.
  No concluir que siempre se conserva o siempre se pierde el mismo correo.
- **Cb36fcad8, 28/10:** el prefijo del número no coincide con el país donde usa
  el servicio. Confirmar región de uso cuando importe; una bandera telefónica
  no acredita ubicación ni compatibilidad regional.
- **Cef47740d/C433e840a:** audios que obligan a pedir escritura. Una transcripción
  opcional para el operador reduciría pasos; requeriría límite de tamaño,
  presupuesto y validación. No se conoce el contenido del audio desde el texto.

No duplicar los módulos de soporte y códigos ya disponibles. La mejora está
en identificar el episodio y llevar al operador al dato correcto.

### 7. Distinguir atención pendiente, ausencia y resolución

Se detectan **101 hilos candidatos** cuyo último bloque entrante con alguna
señal temática no tiene un saliente sustantivo posterior; **17** son del
09/11 en adelante. No son 101 errores ni 101 clientes abandonados: hay
ausencia, cierres breves, atención externa e histórico incompleto.

**C53e73b3f, 11/11:** recibe ausencia y después «???». **Ca5ab3dea** es una
consulta comercial concreta pendiente de respuesta. Deben verse por separado
«recibido durante ausencia», «espera validación», «soporte en gestión» y
«consulta comercial sin resolver». La acción de retomar con IA ya existe.

Propuesta: dar prioridad a consulta pagada/código/soporte pendiente; registrar
resolución con actor y fecha. «Ya se pudo» puede ser candidato de resolución
si el contexto lo confirma; «ya se pudo, pero...» no. Un saludo automático,
un aviso de ausencia o cualquier saliente no equivalen a resolver la consulta.
Una conversación oculta puede seguir necesitando atención.

### 8. Mejorar espera, horarios y tono de atención

**C2211329e, 10/11:** la conversación registra descontento después de reproches
por insistir y escribir desde otro huso horario. No acredita una venta perdida,
pero sí fricción evitable. Sustituir reprensiones por confirmación de recepción,
paso siguiente y una expectativa configurada. Las respuestas humanas también
necesitan este criterio; no deben aprenderse frases hostiles como estilo del bot.

El aviso actual pide «revisa nuestro horario» sin detallar el horario en el
propio mensaje. Conviene configurar y mostrar días, horas y zona, sin inferirlos
de que el operador respondió a determinada hora. Un acuse de soporte sería una
regla nueva: requiere aprobar su texto y alcance frente al silencio de soporte.

## Aprendizaje, calidad de datos y medición

### Aprender por cobertura y mantener revisión

Hay **15 ejecuciones diarias** del 27/10 al 10/11: **966 ocurrencias de chats
elegibles por día y 178 muestras analizadas** (18,4%). No son 966 personas
distintas. El selector toma hasta 12 chats con intervención humana y los ocho
últimos turnos de cada muestra. Esto sesga hacia conversaciones recientes
atendidas y puede omitir abandonos o consultas con solo respuesta automática.

Existen **24 propuestas pendientes**, **4 rechazadas y ninguna aprobada**.
Las cuatro últimas ejecuciones terminaron sin propuestas guardadas; no son
errores del proveedor. Analizar no equivale a activar aprendizaje.

Mejora propuesta: barrido local diario de todo el día anterior, selección
variada por intención y por resultado, deduplicación por cliente/episodio,
inclusión de consultas no atendidas y comparación con reglas actuales. Enviar
solo una muestra pequeña y depurada al modelo con presupuesto explícito;
conservar revisión del dueño para propuestas y cambios en ramas fijas. Usar
ejemplos de problemas y de silencio correcto como corpus de regresión.
No reenviar todo el histórico al proveedor cada día ni ampliar aprendizaje
para que invente precios, stock, garantías o políticas.

La inspección encontró cadenas de aspecto sensible sin etiqueta explícita que
el depurador heurístico puede dejar pasar. Reforzar y probar ese filtro antes
de ampliar las muestras enviadas a modelos; el informe solo conserva citas
manuales seguras. La herramienta de esta auditoría no exporta fragmentos por defecto.

### Fechas, vacíos y duplicados históricos

- Dos mensajes necesitaron fecha de registro por timestamp inválido. La
  auditoría los conserva con ese respaldo; ninguna fila quedó fuera por fecha.
- Hay **731 entrantes de tipo texto sin cuerpo, adjunto ni cita en 253 chats**.
  Ninguno es del 09/11 en adelante en este corte. No se interpreta su contenido
  ni se inventan respuestas. La recuperación de contenido ya tiene un arreglo
  previo; investigar recuperabilidad no autoriza borrar filas.
- Se detectan **6 registros automáticos repetidos en diez minutos, en 6 hilos**,
  todos anteriores al 09/11. Hay ecos/duplicados históricos en los fragmentos:
  el registro no prueba por sí solo que se enviaran dos veces al teléfono.
- Los **3 candidatos de cotización tras señales de posventa** son del 27 y
  31/10. Los tres ya están cubiertos por reglas actuales de soporte; no hay
  nuevos candidatos de esa heurística desde el 09/11. No garantiza detectar
  toda forma posible de soporte.

### Métricas que ayudan a mejorar la atención

La medición temporal usa el primer entrante de una ráfaga consecutiva y el
próximo saliente exitoso distinto de ausencia, limitando la espera a 24 horas.
En 8.446 pares, mediana **35 s** y p90 **402 s**. Los 579 pares terminados en
automático tienen mediana **11 s** y p90 **14 s**. Son intervalos entre fechas
registradas, no latencia de WhatsApp ni tiempo hasta resolver o cerrar una venta.

Priorizar en Resultados: consultas comerciales respondidas, paso oferta→pago,
pagos pendientes de validación, consultas resueltas, motivos concretos de handoff
y reincidencia de soporte por suscripción. Los eventos actuales registran motivos
genéricos como `policy_handoff`; hace falta explicar la rama, no solo el resultado.

Hay 358 ventas registradas por API en 324 chats. Ese registro no incluye
necesariamente ventas hechas por fuera del módulo. `total_cents` conserva el
importe de la API y Resultados lo agrega como ingresos; para medir ingreso real
al cliente y margen conviene guardar precio cobrado y coste por separado, sin
asumir que el importe descontado al admin es el precio cobrado por WhatsApp.

## Verificación y orden de implementación propuesto

Producción responde saludable con **1.10.90**. El hash del clasificador local
y del archivo del contenedor activo coincide:
`533600c1196ece0908c44c2f46a05c3dc84c24489edf8560d289d3f735a36f1e`.
Se ejecutaron **15 sondas puras** con perfiles sintéticos; no usaron la memoria
real, la API de IA ni envíos. Corroboran los huecos de intención, duración,
cantidad, alias y prioridad de confianza; no prueban una causa histórica completa.

El combo que incluye Netflix + Prime + Apple TV sin tarifa completa sí se deja
para revisión, al igual que «no puedo entrar a Netflix». Compra simple,
confirmación de interés y petición contextual de pago funcionan en los controles.

Orden recomendado:

1. Prioridad de comprobantes/posventa y frases de intención mezclada; regresiones
   de soporte, pago, ausencia, revendedores y control humano.
2. Alias `hbomax`, cantidad/modalidad/duración y listado de catálogo, conservando
   pedidos completos y tarifas configuradas.
3. Fichas aprobadas de prestaciones, garantía, dispositivos y stock; aportar los
   datos faltantes antes de permitir al bot responderlos.
4. Cola por estado de atención, ayuda contextual al operador y mejor comunicación
   de espera/horarios.
5. Muestreo diario diverso, depuración reforzada y revisión de propuestas; métricas
   de resolución y valor real cobrado.

Este es un **informe y una propuesta**, sin nuevas reglas activadas. Los futuros
cambios deben actualizar
[`ARBOL-DECISIONES-CONVERSACIONES.md`](ARBOL-DECISIONES-CONVERSACIONES.md)
junto con la implementación. Ese documento conserva una contradicción antigua
de máximo tres productos frente a la regla actual de hasta diez; debe aclararse
en el siguiente cambio del árbol. El proceso diario sigue limitado al día anterior.

### Implementación posterior de la revisión

El propietario aprobó ejecutar los cambios el 11/11/2026. La versión **1.10.91**
implementa prioridad de pagos, alias, catálogo, cantidades/duración y selección
diaria diversa según [spec 086](../specs/086-bot-intencion-catalogo/spec.md).
El [árbol canónico](ARBOL-DECISIONES-CONVERSACIONES.md) describe su alcance exacto.
Las fichas de prestaciones, horarios, nuevos acuses de soporte y métricas de
importe cobrado requieren datos o implementación adicional; no se inventan como
parte de las respuestas nuevas. En 1.10.92, las cotizaciones pasan a depender
de la confirmación manual de stock; el agente no tiene la sesión de navegador
que la API de inventario exige. El contenido anterior conserva el corte de la
auditoría y no acredita resultados posteriores al despliegue.
