# Validación de atención — 7 de noviembre de 2026

Se revisó **el día anterior completo: 6 de noviembre**, de 00:00 a 24:00 en
America/Bogota. Se usó la fecha de WhatsApp y, solo si faltaba, la de guardado.
La revisión anterior del día 6 era parcial hasta las 18:22; este corte la amplía.
No se leyó todo el historial ni se hicieron llamadas adicionales a la API de IA.

## Muestra y exclusiones

Hubo 95 chats individuales con 1.193 mensajes. Se excluyeron 12 chats marcados
como revendedor y 5 personales, con un contacto que pertenece a ambas categorías.
Quedaron 79 chats y 898 mensajes para inspección. Los 78 grupos (3.872 mensajes)
solo se contaron; sus contenidos no entraron en la revisión.

Se retiraron de la evidencia comercial cuatro casos adicionales: una conversación
personal sin marcar (23 mensajes), un aviso de WhatsApp, un registro de texto
vacío y un contenido de archivo opaco. No se modificaron contactos por inferencia
ni se extrajeron reglas de la conversación personal. Se recomienda al dueño
marcar los contactos personales para que el proceso diario también los excluya.

La base comercial revisada contiene **75 chats y 872 mensajes**:

| Línea | Chats | Entrantes | Humanos | Automáticos |
|---|---:|---:|---:|---:|
| WhatsApp 2 | 39 | 239 | 192 | 30 |
| WhatsApp principal | 4 | 49 | 33 | 8 |
| WhatsApp 4 | 32 | 172 | 149 | 0 |
| Total | 75 | 460 | 374 | 38 |

Los 38 automáticos se distribuyen en 19 chats; no equivalen a conversaciones
resueltas. WhatsApp 4 estaba manual durante ese día; su silencio no es un fallo
del agente. La activación solicitada el día 7 no se aplica retroactivamente.
No se observaron automáticos en los revendedores ni en los personales marcados.

La evidencia se depuró en la VPS antes de revisarla. Se ocultaron datos de
acceso, códigos, teléfonos, correos y enlaces. Las referencias Cxxx son
seudónimos de este corte. No se conservan transcripciones ni identificadores
de clientes en este informe. No se interpretaron imágenes o audios.

## Hallazgos incorporados en 1.10.81

1. **Errores al escribir Netflix.** C025 recibió saludo automático pero el dueño
   debió cotizar ante «Netflis». C069 contiene «neflitx». El clasificador activo
   no reconocía ninguna de las dos variantes. Se agregan como alias concretos;
   soporte, negaciones y reventa mantienen prioridad. No se usa semejanza libre
   que pueda elegir otra plataforma.
2. **Confirmaciones naturales del número de pago.** C021 dice «A q número te
   cancelo», C034 «Y al mismo número te consigno» y C056 «Te cancelo al mismo
   número». Se reconoce la intención solo después de una oferta o del proceso.
   Se usa `/pago` guardado, una vez, y se entrega al dueño para validar. No se
   confunde «ya te cancelé» o cancelar el servicio con una venta nueva.
3. **Fallas de servicio y perfil.** C003 dice «No tengo servicio desde anoche»,
   C018 «No me da inicio al perfil» y C042 menciona Amazon desactivada. Se
   amplía la detección de soporte para que estas formas no coticen si incluyen
   una plataforma. Se comprueba también la forma corta «Amazon está desactivada».
4. **Evidencia del aprendizaje.** El análisis automático del día ya estaba
   terminado: 67 conversaciones elegibles, 12 muestras y 2 propuestas pendientes.
   La validación adicional cubre más chats sin volver a llamar al modelo.
   Las propuestas se descartan: la de viaje cita ejemplos que no contienen
   sus disparadores; la de «te cancelo» interpreta un pago como intento de
   obtener credenciales y utiliza entregas ocultadas como respuesta ejemplar.
   Desde esta versión se exige que cada frase tenga evidencia legible y
   correspondiente al disparador en generación, aprobación y exportación.

Las simulaciones sobre la imagen activa previa reprodujeron siete fallos en
ocho sondas: dos alias, tres solicitudes de pago y dos formas cortas de soporte.
La frase larga de Amazon quedó en silencio por otra guarda; eso no acreditaba
que se hubiese reconocido el soporte. Las pruebas nuevas cubren ambas formas,
compras legítimas, negaciones, pagos ya realizados y no repetición de `/pago`.

## Mejoras anteriores que este corte vuelve a confirmar

- C019 perdió la solicitud «¿Tienes llave?»; C022 cotizó plataformas que el
  cliente excluía; C077 quedó esperando tras «dame un momento». Son evidencias
  anteriores a las correcciones de 1.10.75, no pruebas de que sigan fallando hoy.
- C043 recibió solo Disney al pedir Netflix y Disney después de cotizar Netflix.
  El catálogo central y la suma de combos de 1.10.79 sustituyen ese comportamiento.
- C072 quedó con aviso de ausencia ante una consulta comercial; C036 dejó un
  soporte sin atender durante el corte. Se deben revisar en la cola de pendientes,
  conservando la prioridad de soporte y sin responder turnos antiguos en lote.

## Pendientes que no se convierten en reglas automáticas

- **Intervención humana y turno en curso:** C035 registró un saludo del operador
  a las 23:55:47, seguido de saludo automático a las 23:55:49 y oferta automática
  a las 23:55:58. El mensaje humano ya estaba guardado antes de los automáticos;
  no se atribuye a retraso de importación. Debe revisarse la toma de control en
  envíos del CRM y la cancelación del turno en curso. Añadir vocabulario no
  resuelve esa coordinación. Este informe no la presenta como corregida.
- **Productos sin ficha:** no se copia la oferta de ChatGPT escrita manualmente,
  afirmaciones de versiones/modelos, garantías negociadas o productos fuera del
  catálogo. Hace falta una ficha aprobada en Plataformas y precios.
- **Descuentos y modalidades:** C061 negoció un descuento y C033 una modalidad
  internacional. No se aprenden como tarifas generales. Los combos conservan
  la suma del catálogo, salvo una política explícitamente aprobada.
- **Trato al cliente:** en varios soportes aparecen reproches, afirmaciones
  técnicas sin comprobación y tiempos negociados. No se imitan. Conviene preparar
  plantillas neutrales para el operador y comunicar solo estados comprobados.
- **Datos de países o identificadores:** un prefijo telefónico no acredita dónde
  se usará una cuenta. No se elige una modalidad internacional por inferencia.

Las decisiones vigentes están en
[el registro canónico](ARBOL-DECISIONES-CONVERSACIONES.md). No se aprueban nuevas
reglas aprendidas, precios, descuentos ni respuestas abiertas con esta revisión.

## Control manual de la IA solicitado después

El propietario pidió poder devolver a la IA una conversación que está en
atención humana. La misma entrega añade el botón en los detalles del chat:
limpia su pausa para los mensajes nuevos, informa errores y conserva las
exclusiones. No borra mensajes ni reinicia etapas. Es una acción explícita del
operador, independiente del aprendizaje y del pendiente de coordinación C035.
