# Revisión individual de propuestas pendientes — 11/11/2026

Se inspeccionaron las 24 propuestas pendientes, ordenadas por creación e ID,
con evidencia depurada y consultas SELECT limitadas a la organización del dueño.
R1–R24 son referencias de esta revisión, no identificadores de clientes.

Ninguna debe activarse en su forma actual. Algunas proponen respuestas de
soporte para preguntas comerciales; otras inventan activadores que no aparecen
en sus ejemplos. Una propuesta aparentemente correcta puede duplicar una rama
fija ya implementada. Los ejemplos no autorizan políticas nuevas ni condiciones
de garantía, disponibilidad, devolución o medios bancarios.

| Ref. | Activador representativo | Evaluación |
|---|---|---|
| R1 | Sigue estando disponible → `/enlace` | Respuesta de acceso incorrecta para disponibilidad; frase sin evidencia literal |
| R2 | Reiniciar perfiles | Los ejemplos no acreditan esos activadores |
| R3 | Un solo dispositivo | Evidencia de cliente ocultada; no acredita regla |
| R4 | Estoy de viaje | Ejemplos de códigos ocultados; no acreditan el activador |
| R5 | No se vence / aparece bloqueada | Frases ausentes y evidencia de códigos; no acreditar renovación |
| R6 | Para celular / en el TV → `/celular` | No se demuestra que esa respuesta sea válida para todos los dispositivos/productos |
| R7 | Sigue disponible → `/enlace` | Respuesta de acceso para intención comercial; ejemplos no coinciden |
| R8 | No puedo acceder / me aparece | Soporte fijo ya existe; activadores adicionales sin evidencia literal |
| R9 | Cierra la sesión | La respuesta del dueño está ocultada; no acredita acción nueva |
| R10 | Envía foto del dispositivo | Las frases no aparecen en el mensaje de cliente usado como evidencia |
| R11 | Se puede ahora → `/combos` | El humano responde pago; no acredita responder combos |
| R12 | Me pasa los datos → `/enlace` | Entrega/código ocultados; no autoriza instrucciones automáticas de acceso |
| R13 | No quiere servir / llevo más de una hora | Soporte existente y activadores no acreditados en conjunto |
| R14 | Sigue disponible → humano | Desvía apertura comercial a humano sin evidencia de esa frase |
| R15 | Cuál es la diferencia | El ejemplo no contiene el activador ni una explicación de modalidades |
| R16 | No me deja | Tiene evidencia legible, pero ya está cubierto por soporte prioritario |
| R17 | Faltó un servicio / cómo es el proceso | No se acreditan los dos activadores; proceso ya tiene rama fija |
| R18 | Cómo puedo ver esa película | La frase propuesta no aparece literalmente; no autoriza catálogo audiovisual |
| R19 | Me aparece así | El ejemplo no contiene la frase propuesta; soporte requiere contexto |
| R20 | No he podido ver / no puedo acceder | Ejemplo sin petición de acceso y respuesta ocultada |
| R21 | Decía en el anuncio | La frase no aparece en el cliente; precios excepcionales no se aprenden |
| R22 | Disponible este artículo → `/enlace` | Evidencia no relacionada y respuesta incorrecta para apertura |
| R23 | No me sale acceso | Ejemplos de resolución/soporte sin esa frase literal |
| R24 | Devolución del dinero | Uno de los activadores tiene evidencia; los otros no. Solicitudes de devolución quedan al dueño; no se autoriza ejecutar devoluciones |

La revisión no modificó el estado de esas filas ni aprobó ninguna propuesta.
Las mejoras de 1.10.91 se implementan en ramas explícitas del árbol canónico,
con pruebas de regresión. El nuevo selector mantiene observaciones sin respuesta
humana como observaciones, y exige evidencia real para futuras propuestas.
