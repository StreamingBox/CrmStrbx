# Aprendizajes de mattpocock/skills para Strbx CRM

Fecha de revisión: **2026-11-07**.

Repositorio: [mattpocock/skills](https://github.com/mattpocock/skills).
Revisión analizada: [`4ae2317ddb22b046e26455e4f9c9b3aaaf62212d`](https://github.com/mattpocock/skills/tree/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d),
del 2026-10-31. Versión declarada del paquete: `1.3.2`.

Este documento conserva una síntesis y propuestas para nuestro proyecto.
Las recomendaciones de aplicación están separadas de lo que el repositorio
externo describe. Guardar este análisis no instala sus skills ni modifica el
comportamiento del bot comercial.

## Cuándo consultar esta guía

[AGENTS.md](../AGENTS.md) enlaza este índice para que la elección de prácticas
quede registrada en el repositorio y pueda retomarse en otras conversaciones.
El tipo de tarea determina qué secciones consultar:

| Caso de la tarea | Secciones | Qué aplicar |
|---|---|---|
| Error, respuesta equivocada o mensajes ausentes | 2.1, 2.3 y 5 | Reproducir el síntoma exacto y comprobar la corrección con el mismo caso |
| Lentitud, demora de sincronización o consumo de RAM | 2.2 | Medir el tramo o proceso responsable antes de elegir una optimización |
| Nueva función o cambio que cruza varias capas | 2.4 y 2.7 | Entregar un recorrido completo y contrastarlo con el pedido |
| Refactorización o diseño de interfaces | 2.5 | Concentrar reglas y verificar el comportamiento a través de interfaces pequeñas |
| Términos ambiguos como cuenta, línea, sesión, soporte o código | 2.6 | Precisar el concepto del negocio y usarlo consistentemente |
| Publicación o revisión de un cambio | 2.7 y 2.8 | Revisar intención, calidad, evidencia, versión y alcance de la entrega |
| Documentación o continuación de trabajo anterior | 2.9 y 2.10 | Consultar referencias canónicas y registrar estado real, decisiones y pendientes |
| Cierre de un incidente o fallo repetido del proceso | 2.10 | Proponer una comprobación o mejora concreta que evite repetirlo |

Usar una práctica de esta tabla consiste en adaptar el método a la tarea
actual. Las propuestas de desarrollo de la sección 3 requieren formar parte
del alcance autorizado antes de implementarse. Para modificar respuestas del
bot se consulta además el [árbol de decisiones](ARBOL-DECISIONES-CONVERSACIONES.md).

## 1. Qué se revisó

Se clonó una copia de lectura y se inventariaron los **39 archivos SKILL.md**:

| Grupo | Cantidad | Estado descrito por el autor |
|---|---:|---|
| `engineering` | 20 | Herramientas para diseñar, implementar, diagnosticar y revisar |
| `productivity` | 7 | Herramientas de comunicación, documentación y continuidad |
| `in-progress` | 8 | Experimentales; pueden cambiar o desaparecer y están excluidas del plugin |
| `misc` | 4 | Congeladas y sin mantenimiento según la política de alcance |

Se revisaron en profundidad 16 skills: `diagnosing-bugs`, `tdd`,
`codebase-design`, `improve-codebase-architecture`, `domain-modeling`,
`code-review`, `pr`, `writing-for-agents`, `handoff`, `to-spec`, `to-tickets`,
`implement`, `implement-spec`, `research`, `retro` y `prototype`.
También se leyeron referencias sobre pruebas, mocks, glosarios y diseño,
además de README, alcance, licencia y descripciones del resto del catálogo.

El repositorio aporta procedimientos para agentes de desarrollo. Sus archivos
son material de análisis; las instrucciones vigentes de Strbx CRM siguen en
[AGENTS.md](../AGENTS.md) y su constitución.

Fuentes: [README](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/README.md),
[alcance y mantenimiento](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/SCOPE.md),
[estado experimental](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/in-progress/README.md).

## 2. Aprendizajes que más nos sirven

### 2.1. Diagnosticar el síntoma exacto antes de decidir la solución

El aprendizaje principal es construir una comprobación repetible que detecte
el fallo reportado. Después se reduce el caso, se comparan hipótesis con
predicciones concretas y se cambia una variable por vez. Un proceso que termina
sin errores todavía puede haber atendido el chat equivocado o calculado mal.

**Aplicación propuesta:** ante mensajes ausentes o lentos, seguir el mismo
mensaje y la misma línea desde WhatsApp hasta su presentación en pantalla.
Para un problema del bot, comprobar la acción y el texto esperados, incluyendo
el silencio cuando corresponde. Registrar causa confirmada y prueba original.

Fuente: [diagnosing-bugs](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/diagnosing-bugs/SKILL.md).

### 2.2. Medir el rendimiento en el punto donde se pierde tiempo

La guía de diagnóstico distingue los problemas de rendimiento: primero una
medición base, después la intervención. La investigación debe poder comparar
el mismo recorrido antes y después, con datos suficientes para identificar
el tramo responsable.

**Aplicación propuesta:** medir por separado recepción del conector, guardado,
consulta de bandeja, publicación SSE y renderizado. Para RAM, distinguir proceso
Node, Chromium por sesión y otros contenedores. Una propuesta de caché, índice
SQL, menor payload o servicio Go debe responder al tramo medido. El lenguaje
del backend por sí solo no identifica ese tramo.

Referencia de implementación actual: [conector WhatsApp Web](../src/server/whatsapp-web/client.ts).
Fuente metodológica: sección de rendimiento de
[diagnosing-bugs](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/diagnosing-bugs/SKILL.md).

### 2.3. Probar comportamientos que puedan fallar de verdad

Una prueba útil observa una capacidad a través de una interfaz estable.
El valor esperado debe venir de un ejemplo resuelto o de la especificación,
en lugar de recalcularlo con el mismo algoritmo bajo prueba. Los mocks son
especialmente útiles para dependencias externas, tiempo y aleatoriedad;
simular todos los colaboradores internos puede ocultar errores de integración.

**Aplicación propuesta:** usar casos literales como estos:

| Entrada / condición | Resultado esperado |
|---|---|
| Netflix 15.000 + Prime Video 9.000 | Cotización de 24.000 COP |
| «Ya no tengo acceso a Netflix» | Soporte y silencio comercial |
| Misma combinación solicitada otra vez | Sin duplicar la oferta |
| Producto solicitado desactivado | Sin cotización parcial |
| Fallo al consultar las tarifas | Sin reutilizar precios antiguos |
| Repetición del mismo evento entrante | Un solo efecto observable |

Fuentes: [tdd](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/tdd/SKILL.md),
[ejemplos de pruebas](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/tdd/tests.md),
[uso de mocks](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/tdd/mocking.md).

### 2.4. Terminar recorridos pequeños que atraviesen todas las capas

El repositorio propone dividir el trabajo en entregas que ya demuestren una
capacidad completa. Cada tarea declara de qué otras tareas depende. Para un
cambio transversal incompatible, plantea introducir la nueva forma, migrar
los consumidores y retirar la anterior al final.

**Aplicación propuesta:** una entrega de tarifas debe permitir editar una
plataforma, guardar el cambio, consultarlo y observar una cotización correcta.
Después se amplía a combos, alias y desactivaciones. Esto produce evidencias
útiles antes de acumular varias pantallas y endpoints pendientes de integración.

Fuentes: [to-tickets](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/to-tickets/SKILL.md),
[implement](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/implement/SKILL.md),
[implement-spec](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/implement-spec/SKILL.md).

### 2.5. Concentrar reglas detrás de interfaces pequeñas

Un módulo aporta valor cuando reúne una responsabilidad que sus consumidores
pueden usar sin conocer sus detalles internos. Su interfaz incluye errores,
invariantes y condiciones de uso. Separar transportes o implementaciones tiene
sentido cuando existe una variación real y una forma útil de verificarla.

**Aplicación propuesta:** mantener juntas las decisiones sobre cotización,
soporte, deduplicación y línea de origen dentro de sus responsabilidades
respectivas. Evitar que cada botón o endpoint vuelva a interpretar esas reglas.
La arquitectura se debe mejorar primero donde las modificaciones reales
resultan difíciles de verificar.

Fuentes: [codebase-design](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/codebase-design/SKILL.md),
[dependencias y pruebas](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/codebase-design/DEEPENING.md),
[revisión de arquitectura](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/improve-codebase-architecture/SKILL.md).

### 2.6. Definir el vocabulario del negocio

Las definiciones breves y compartidas reducen las interpretaciones distintas
entre usuario, interfaz, código y agente. El glosario describe conceptos del
negocio; una decisión técnica con alternativas y consecuencias se documenta
aparte cuando su justificación resulta necesaria para el futuro.

**Glosario inicial propuesto para Strbx CRM:**

| Término | Significado que conviene acordar y documentar |
|---|---|
| Línea | Número empresarial que recibe o envía los mensajes |
| Sesión | Vinculación técnica que permite usar una línea en el CRM |
| Conversación | Hilo con un destinatario, asociado a su línea de origen |
| Contacto | Persona identificada por el negocio; puede escribir a varias líneas |
| Consecutivo | Código de cliente o revendedor asignado por el negocio |
| Cuenta vendida | Acceso o suscripción entregada mediante una venta |
| Código de acceso | Código temporal solicitado para una cuenta |
| Soporte | Atención de un problema de una cuenta existente |
| Tarifa comercial | Precio comunicado al cliente desde el catálogo del CRM |
| Costo de compra | Importe aplicado por la plataforma de ventas al administrador |
| Atención humana | Estado que reserva la respuesta al operador |

Estas definiciones son propuestas de este análisis, no una migración del modelo.
Fuentes: [domain-modeling](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/domain-modeling/SKILL.md),
[formato del glosario](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/domain-modeling/GLOSSARY-FORMAT.md).

### 2.7. Revisar intención y calidad como preguntas distintas

Una revisión debe comprobar tanto el cumplimiento de lo solicitado como la
calidad y las convenciones del cambio. Conviene fijar la revisión de partida
y la especificación utilizadas, para que el alcance sea verificable.

**Aplicación propuesta:** revisar por un lado si el cliente recibe la suma
correcta, conserva la línea y respeta soporte; por otro, permisos, aislamiento
por organización, validación y manejo de errores. El número de pruebas aprobadas
no demuestra por sí solo que la interpretación del pedido fue correcta.

Fuente: [code-review](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/code-review/SKILL.md).

### 2.8. Documentar evidencia, reversibilidad y alcance de cada entrega

El formato de PR del repositorio pide una explicación breve, evidencia del
cambio y una evaluación de cuánto cuesta volver atrás y a qué puede afectar.

**Aplicación propuesta:** registrar commit, versión desplegada, migraciones,
configuración operativa afectada y comprobación funcional. En una entrega de
WhatsApp, distinguir entre servicio saludable, sesión lista y recepción/envío
real comprobados. Cada afirmación necesita su evidencia correspondiente.
Para una migración, registrar también la compatibilidad con el código anterior.

Fuente: [pr](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/pr/SKILL.md).

### 2.9. Escribir documentación que se encuentre y se mantenga vigente

Las referencias deben indicar cuándo conviene leerlas. La documentación
siempre cargada tiene un costo de atención; los detalles se pueden consultar
cuando sean relevantes. Las explicaciones de una decisión aportan más valor
que duplicar configuraciones fáciles de consultar y que pronto pueden cambiar.

**Aplicación propuesta:** conservar el
[árbol de decisiones canónico](ARBOL-DECISIONES-CONVERSACIONES.md) como referencia
de reglas comerciales. En futuras mejoras de documentación, revisar duplicados
entre guías y distinguir reglas vigentes de incidentes históricos. Los comandos
y versiones deben verificarse contra el proyecto antes de ejecutarlos.

Fuente: [writing-for-agents](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/productivity/writing-for-agents/SKILL.md).

### 2.10. Conservar continuidad y convertir incidentes en mejoras verificables

El resumen de continuidad enlaza los artefactos existentes y preserva el estado
pendiente con secretos omitidos. La retrospectiva busca mejorar navegación,
herramientas y comprobaciones del entorno a partir de lo ocurrido en una sesión.

**Aplicación propuesta:** al retomar trabajo, identificar versión local,
commit publicado, versión del servidor, cambios de configuración y validaciones
pendientes. Cuando un error pueda detectarse mecánicamente, proponer una
comprobación automatizada antes que añadir otra advertencia extensa al contexto.

Fuentes: [handoff](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/productivity/handoff/SKILL.md),
[retro](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/retro/SKILL.md).

## 3. Oportunidades concretas para nuestro CRM

Esta tabla propone trabajo posterior; no afirma que estas mejoras hayan sido
implementadas con este documento ni que los incidentes anteriores sigan abiertos.

| Prioridad | Propuesta | Evidencia de que aporta valor |
|---|---|---|
| Alta | Conjunto de casos comerciales anonimizados con entrada, contexto y acción esperada | Detecta una oferta enviada a soporte, una respuesta a revendedores o una oferta duplicada |
| Alta | Comprobación de estados de WhatsApp por línea y sesión | Diferencia sesión caída, restricción, modo manual y agente apagado sin confundirlos |
| Alta | Correlación de un mensaje a través del conector, BD, SSE y pantalla | Identifica el tramo de una demora y compara tiempos antes/después |
| Media | Casos de contrato compartidos para cotizaciones TypeScript/Python | Ambos motores producen los mismos importes, duraciones y resultados de silencio |
| Media | Glosario de los conceptos de la sección 2.6 | Soporte, códigos, cuentas y sesiones tienen un significado consistente |
| Media | Comprobación de release que contraste Git, imagen y salud del servidor | La versión que se reporta como publicada coincide con la que está ejecutándose |
| Según necesidad | Prototipo aislado de un flujo o pantalla difícil de decidir | Resuelve una pregunta concreta antes de incorporarlo al producto |

La propuesta de contrato compartido surge de observar que actualmente existen
[formato y suma en TypeScript](../src/lib/platform-prices.ts) y
[cotización determinista en Python](../deploy/vps/crm/commercial_guard.py).
Conviene compartir los ejemplos esperados entre ambos lenguajes; la existencia
de dos implementaciones no demuestra por sí sola una divergencia.

Para prototipos, la fuente recomienda aislar el estado, hacerlos fáciles de
ejecutar y conservar la decisión validada por separado del código experimental:
[prototype](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/prototype/SKILL.md).

## 4. Cómo adaptar estas ideas a nuestra manera de trabajar

- Aprovechar la información ya confirmada de la conversación para definir el
  resultado esperado. Preguntar cuando falte una decisión que cambie el resultado.
- Elegir verificaciones según el riesgo y el comportamiento cambiado; conservar
  los controles obligatorios del proyecto. Una modificación documental requiere
  comprobaciones distintas a las de un envío de mensajes o una migración.
- Aplicar las autorizaciones vigentes del propietario y las reglas del entorno.
  Las entrevistas y aprobaciones adicionales de los archivos externos no se
  convierten automáticamente en requisitos de Strbx CRM.
- Elegir herramientas y dependencias por una necesidad demostrada. Las propuestas
  experimentales y las herramientas específicas de otro agente requieren una
  evaluación propia antes de adoptarse.
- Mantener las reglas del bot en su documento canónico y conservar los casos de
  ejemplo anonimizados. Este análisis trata del desarrollo del CRM; las propuestas
  comerciales necesitan la aprobación correspondiente antes de gobernar respuestas.

Es una adaptación deliberada: el repositorio combina habilidades pequeñas y
procedimientos que se pueden seleccionar. La especificación puede aprovechar
lo ya discutido, como hace
[to-spec](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/to-spec/SKILL.md),
sin trasladar literalmente cada paso de entrevista, instalación o delegación.

## 5. Guion breve para futuras correcciones

1. Describir el comportamiento esperado con un ejemplo concreto.
2. Identificar la versión, el entorno y la línea o función afectada.
3. Preparar una comprobación que detecte el síntoma reportado.
4. Comparar las causas posibles con evidencia; medir si el problema es rendimiento.
5. Corregir un recorrido completo y volver a ejecutar el caso original.
6. Revisar reglas comerciales, permisos, duplicados y compatibilidad aplicables.
7. Registrar evidencia, archivos canónicos afectados y estado real de publicación.

Este guion es una referencia de trabajo. Su aplicación debe ajustarse a la
solicitud concreta, al riesgo y a las instrucciones vigentes del proyecto.

## 6. Fuentes, límites y reutilización

El análisis se realizó sobre la revisión fijada al inicio; no describe versiones
posteriores ni constituye una auditoría de seguridad de las 39 skills.
Se elaboró una síntesis propia en español y se conservaron enlaces a las
fuentes primarias, siguiendo la idea de investigación trazable de
[research](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/skills/engineering/research/SKILL.md).

El proyecto externo usa
[licencia MIT](https://github.com/mattpocock/skills/blob/4ae2317ddb22b046e26455e4f9c9b3aaaf62212d/LICENSE).
Si más adelante se incorporan copias o porciones sustanciales de su código o
documentación, se debe conservar el aviso de autoría y la licencia exigidos.
