# Revisión de atención automática — 6 de noviembre de 2026

## Alcance y evidencia

Revisión solicitada por el propietario del **día en curso**, desde las 00:00
hasta las **18:22:43 de America/Bogota**. Es un corte parcial; no incluye lo que
ocurra después. La selección usa `wa_timestamp` y solo usa `created_at` cuando
falta el timestamp de WhatsApp, para no confundir una importación con actividad
de hoy. No se consultó el historial completo ni se ejecutó el Laboratorio.

Se registran 55 chats individuales con 634 mensajes. Se excluyen del análisis
comercial 8 chats de revendedores (174 mensajes), 3 contactos personales
marcados (7 mensajes) y un chat de carácter personal todavía sin marcar
(23 mensajes). Este último se detectó al revisar la clasificación y no se usa
como evidencia de aprendizaje. También se excluyen 77 grupos con 2.909 mensajes.
No se modificaron etiquetas de contactos por inferencia.

La base comercial resultante es de **43 chats y 430 mensajes**:

| Línea | Chats | Mensajes de clientes | Respuestas humanas | Automáticos |
|---|---:|---:|---:|---:|
| WhatsApp 2 | 24 | 126 | 115 | 15 |
| WhatsApp principal | 2 | 31 | 19 | 4 |
| WhatsApp 4 | 17 | 63 | 57 | 0 |
| **Total** | **43** | **220** | **191** | **19** |

Los 19 automáticos aparecen en 11 chats: 7 saludos, 7 respuestas de plataformas
(incluidas dos combinaciones), 3 avisos de ausencia, 1 explicación del proceso
y 1 respuesta de combos. No equivalen a 19 conversaciones resueltas ni a una
medida de calidad. No hubo automáticos en los revendedores ni en los contactos
personales marcados.

Los textos se depuraron dentro de la VPS antes de revisarlos: se ocultaron
entregas, contraseñas, códigos, teléfonos, correos y enlaces. Las referencias
`Cxxx` son seudónimos exclusivos del corte, no identificadores del CRM. El
informe no conserva transcripciones ni datos de clientes. No se hicieron
llamadas adicionales al proveedor de IA del CRM ni se enviaron mensajes de prueba.

## Prioridades recomendadas

Las siguientes son **propuestas de mejora**, no reglas nuevas activadas.
Las decisiones vigentes siguen en
[el registro canónico](ARBOL-DECISIONES-CONVERSACIONES.md).

### 1. Entender qué plataformas se están excluyendo

**Error automático observado**, C013, WhatsApp 2, 17:08:
«¿Qué más pantallas vendes aparte de Netflix y Disney?» recibió las ofertas
de Netflix y Disney. Después el cliente tuvo que repetir que buscaba otras.

El reconocimiento actual encuentra nombres, pero no distingue una selección
de una exclusión. Reproducido en el agente de producción sin hacer envíos.

**Propuesta:** detectar primero «aparte de», «además de esas», «otras» y
«excepto». Preguntar qué otra plataforma le interesa o usar un catálogo
aprobado; nunca cotizar las plataformas excluidas ni inventar disponibilidad.
Si no hay un catálogo aprobado, dejarlo al dueño.

### 2. Reconocer solicitudes naturales de pago

**Oportunidad automática perdida**, C012, WhatsApp principal, 17:58:
el agente cotizó Disney y explicó `/proceso`; ante «¿Tienes llave?» dejó de
responder y el dueño tuvo que enviar `/pago`.

Otros ejemplos de hoy: «¿A dónde te giro?» (C003), «Me regala porfa la llave
para depositar» (C016) y «Pa el pago» (C034). Estos últimos estaban en atención
manual o ya pausados: su silencio no se cuenta como un fallo de ejecución
automática. Sí aportan vocabulario que el clasificador actual no cubre.

**Propuesta:** reconocer «llave», «girar», «depositar» y «pa el pago» únicamente
después de una oferta o del proceso, con solicitud afirmativa de pago. Usar
`/pago` guardado y entregar después al dueño para validar. No interpretar un
problema con una clave, una transferencia ya hecha o una pregunta bancaria
aislada como autorización para mandar datos.

### 3. Esperar sin cerrar prematuramente el flujo

C042, WhatsApp 2, 11:11: después de cotizar Netflix y Crunchyroll, el cliente
escribió «Ok, dame un momento». El clasificador actual devuelve silencio con
handoff. El estado del chat al corte también figura en atención humana.

**Propuesta:** «dame un momento», «ya vuelvo» y «espera» deben guardar silencio
conservando el paso comercial. Al volver, el cliente puede continuar por
proceso o pago. Una intervención humana real, soporte, comprobante o pago ya
realizado sigue pausando la automatización. No enviar recordatorios de presión
ni repetir la oferta mientras espera.

### 4. Evitar saludos que preguntan algo ya contestado

C012: el cliente escribió el saludo a las 17:57:57 y nombró Disney a las
17:58:07. El agente preguntó qué plataforma quería a las 17:58:11 y cotizó
Disney a las 17:58:18. La información ya estaba disponible antes de la pregunta.

**Propuesta:** antes del envío, revisar el último turno agrupado; si ya indica
una plataforma comercial válida, responder una sola vez con saludo horario y
la oferta aprobada. Soporte y exclusiones conservan prioridad. También unificar
el saludo horario del atajo de Marketplace: hoy se observó un «Hola» genérico
mientras otros saludos sí se adaptaron a la hora.

### 5. Separar reactivaciones y renovaciones de compras nuevas

C027 contiene «Para hacer reactivar el Disney». Respondió el dueño, no el
agente. En una simulación del agente activo esa frase recibe una oferta nueva:
la palabra «reactivar» no está cubierta por la rama de renovaciones actual.

**Propuesta:** tratar reactivación/renovación como posventa para el dueño, salvo
petición explícita de otra compra. No trasladar a las respuestas rápidas
descuentos negociados ni precios de meses anteriores que aparezcan en el chat.

### 6. Mostrar pendientes al regresar de No disponible

C039, WhatsApp 2: «Para una cuenta de Prime Video» de las 07:53 quedó con el
aviso de ausencia y sin otra respuesta durante el corte. Son más de diez horas.
C020 también conserva un soporte sin respuesta humana hoy desde las 14:22.
No corresponde responderle con una oferta.

**Propuesta:** una cola visible de pendientes que priorice ventas por responder,
soportes y solicitudes de códigos, con fecha y tiempo de espera. Al regresar,
avisar al operador de lo pendiente; no reproducir turnos antiguos automáticamente
ni levantar pausas de soporte. Evitar contar «Gracias» como un caso sin atender.

### 7. Completar el catálogo mediante aprobación

Hay consultas sobre ChatGPT/GPT Plus en al menos cuatro chats hoy, pero no existe
un atajo `chatgpt` en las respuestas rápidas configuradas. También aparece
`chat gpt` separado, una variante que conviene reconocer cuando exista el texto
aprobado. Todas esas conversaciones fueron manuales: no son un fallo de WhatsApp 4.

**Propuesta:** preparar y aprobar la ficha comercial correspondiente antes de
automatizarla: producto, precio, duración y condiciones exactas. No copiar como
regla afirmaciones de modelos, garantías o tarifas escritas en chats. Para
productos sin ficha, mantener atención humana.

### 8. Mejorar la atención de soporte sin automatizar diagnósticos

Se repiten reportes de hogar, códigos, cambios de dispositivo y problemas de
acceso. Los casos con imágenes o ID de cuenta deben conservar su prioridad de
soporte. No hay evidencia hoy de una oferta automática enviada a un reporte
explícito de soporte en los mensajes revisados.

**Propuesta:** plantillas neutrales para el operador y seguimiento del ticket:
confirmar recepción, pedir evidencia y comunicar el estado real. Evitar que el
aprendizaje reproduzca discusiones, reproches, garantías negociadas, supuestas
causas técnicas o tiempos de solución no confirmados. La política vigente sigue
siendo silencio del agente comercial y atención humana ante soporte.

## Calidad del aprendizaje diario

El proceso diario terminó para el 5 de noviembre: 34 conversaciones elegibles,
12 analizadas y **2 propuestas todavía pendientes**. Deben revisarse antes de
aprobarlas:

| Propuesta | Problema | Recomendación |
|---|---|---|
| `/combos` ante «listado precios», «precio combos» o «cuánto vale» | «Cuánto vale» es demasiado genérico y puede referirse a una plataforma concreta. | Acotar al interés explícito en combos; no aprobar la propuesta tal como está. |
| `/enlace` ante «dato de acceso oculto» | El disparador es un marcador de anonimización, no una expresión real del cliente; además la explicación se refiere a códigos de soporte. | Rechazar ese candidato y filtrar marcadores/temas de soporte antes de guardar nuevas propuestas. |

Una conversación personal sin clasificar alcanzó el conjunto de lectura. Debe
ser marcada por el propietario; no se usó como muestra comercial ni se propone
una regla basada en ella. La clasificación por etiquetas ayuda, pero no sustituye
revisar que la evidencia sea comercial y pertinente.

## Verificación y límites

- Se reprodujeron nueve casos sin red ni modelo dentro del contenedor del agente
  actual. Se confirmaron las limitaciones de exclusión, llave/giro, espera y
  reactivación. Los controles de soporte explícito, pago por Nequi y combinación
  de Amazon/Netflix mantuvieron el comportamiento esperado.
- La imagen del agente anuncia `2.0.2-strbx-commercial.6`, commit `3e563fc`.
  El SHA-256 de su clasificador coincide con el del repositorio actual. Una
  copia antigua suelta en el directorio del servidor no representa al proceso
  en ejecución; las conclusiones usan la imagen real.
- El CRM sigue en `1.10.74`, commit `5d851db`. WhatsApp 4 conserva atención
  manual y registra **cero mensajes automáticos hoy**. Este análisis no reactiva
  líneas, conversaciones, propuestas ni tareas pendientes.
- Los estados de pausa se consultaron al corte; no prueban por sí solos cuál
  era la configuración exacta antes de cada mensaje. El silencio en un chat
  pausado, personal, de revendedor o de soporte puede ser correcto.
- Los ejemplos del día solo acreditan lo que el CRM registró. No se infiere la
  intención de imágenes/audios ni se consultó todo el historial para completarlos.

**Orden sugerido de implementación:** exclusiones de catálogo y pagos; después
espera/saludo agrupado y reactivaciones; luego cola de pendientes, catálogo
aprobado y validación de propuestas. Cada cambio del árbol debe actualizar el
registro canónico, añadir casos positivos/negativos y probarse antes del despliegue.

## Publicación aprobada

Después de recibir el informe, el propietario solicita «Subelas a prod».
La versión 1.10.75 implementa pagos, exclusiones, esperas, reactivaciones,
saludo agrupado/horario, cola de pendientes y validación del aprendizaje.
Las dos propuestas inseguras se rechazan; no se aprueban nuevos precios ni
plantillas de catálogo a partir del historial. ChatGPT continúa manual si no
existe su ficha aprobada. WhatsApp 4 y las conversaciones pausadas conservan
sus restricciones. Las reglas efectivas están en el registro canónico.
