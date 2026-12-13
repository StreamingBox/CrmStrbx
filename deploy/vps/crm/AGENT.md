# Agente Irene

Irene recibe despachos del CRM y responde usando sus APIs. El proveedor y el
modelo de lenguaje se configuran en Ajustes → IA; la llave permanece en el CRM.
El servicio externo y su PostgreSQL no publican puertos al host. La adaptación
conserva el contrato del servicio fijado en Compose y `agent.Dockerfile`; la
MariaDB del CRM no cambia.

La imagen local `2.0.2-strbx-commercial.27` presenta al agente como Irene y combina reglas deterministas para
ofertas, precios, stock, pagos y soporte con el modelo para interpretar lenguaje
natural y responder preguntas informativas solo con datos explícitos de la guía.
Las respuestas quedan dentro del árbol: no se inventan ejemplos de plataformas,
preguntas o frases de seguimiento; las aclaraciones solo salen de ramas
deterministas y usan opciones que el cliente nombró. Si no hay regla o dato aprobado, Irene guarda silencio y escala
internamente. Si falta el bloque del árbol, el modelo abierto también queda
bloqueado. Los escalados llevan una causa interna cerrada y se notifican en
la Bandeja, sin anunciar al cliente que lo atenderá el dueño o el equipo. El
agente y la API del CRM bloquean anuncios directos e indirectos de revisión, y
atajos internos. La construcción falla si cambia el punto de extensión esperado
de la versión fijada.

## Instalación en la VPS

Desde `/opt/strbx/sites/crm`, con el CRM ya instalado:

```bash
python3 deploy/vps/crm/configure-agent.py --test-phone NUMERO_INTERNACIONAL
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build app agent
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent-db agent
```

Ese comando deja una instalación nueva limitada al teléfono de prueba. Para
habilitar WhatsApp individual en todas las líneas después de confirmar la
configuración, ejecuta `python3 deploy/vps/crm/configure-agent.py --all-lines`
y recrea `app` y `agent`. Los grupos permanecen bloqueados.

El comando no borra pausas operativas por línea ni pausas de conversaciones.
Para reactivar una línea manual tras una restricción vencida, verifica el fin
de la pausa y retira únicamente los IDs/teléfonos autorizados de las variables
`WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS` y `WHATSAPP_WEB_SUSPENDED_ACCOUNTS`.
Conserva las pausas de soporte/atención humana y evita reanudar despachos viejos.

El instalador guarda los secretos y un respaldo del `.env` con permisos 0600.
No muestra claves ni enciende el interruptor de atención. El destino de despacho
es `http://agent:8000/vocero/dispatch` y la salud `http://agent:8000/health`.
Son direcciones de la red Docker; el dueño no necesita abrirlas en el navegador.
Conserva el complemento Compose en futuras actualizaciones de estos servicios.

En una instalación recién configurada, `configure-agent.py --test-phone`
restringe tanto el CRM como Irene al teléfono de prueba. Para permitir todas las
conversaciones individuales de WhatsApp en todas las líneas, deja
`AGENT_AUTO_REPLY_ALLOWLIST` y `NEA_ALLOWED_WA_IDS` vacías. Mantén
`NEA_TESTER_WA_IDS` con el teléfono de prueba: solo habilita `/reset`. Grupos y
otros canales siguen excluidos. El Laboratorio no envía mensajes reales.

## Flujo automático de ventas

El registro canónico de reglas y ejemplos está en
[`docs/ARBOL-DECISIONES-CONVERSACIONES.md`](../../../docs/ARBOL-DECISIONES-CONVERSACIONES.md).
Toda modificación del árbol debe actualizar ese documento en el mismo cambio.

Con la guía comercial cargada, el agente comercial usa las respuestas rápidas
que ya están guardadas en **Ajustes → Respuestas rápidas** y las tarifas de
**Ajustes → Plataformas y precios**. El perfil del agente
solo entrega al servicio los atajos de plataformas que están en el catálogo,
proceso, pago o Nequi; sus textos no se incorporan al prompt del modelo.

Irene `2.0.2-strbx-commercial.27` deja en silencio y escala solicitudes de
Disney Estándar o Disney sin ESPN; nunca ofrece Premium como sustituto.
Disney genérico y Premium explícito usan el producto Premium configurado y
requieren stock confirmado. También reconoce `disnet`, escala elecciones como
«Disney o Netflix» y toma «me la regalas» como aceptación solo cuando responde
a una cotización vigente.

Las preguntas o reclamos de garantía durante una venta se escalan en silencio;
no se usa el modelo para confirmar una garantía sin un dato aprobado. Si Irene
intenta retractarse de un precio, garantía o condición, se retiene el texto y se
ejecuta handoff interno. La API del CRM vuelve a bloquear esas retractaciones
antes de guardar o enviar el mensaje.

«Disney con ESPN» y «Disney+ con ESPN» son el mismo producto Disney del catálogo:
ESPN es una característica, no una segunda plataforma ni un combo. Se usa la
tarifa y respuesta rápida configuradas para Disney (actualmente $12.000 COP por
30 días). Disney Estándar o Disney sin ESPN sigue sin ofrecerse.

Cuando el dueño devuelve el control a la IA, el CRM marca el nuevo despacho como
`replay`; Irene reevalúa esos mensajes con su memoria previa, pero solo añade al
historial los que todavía no había leído. Para combos, una unidad suma las
tarifas confirmadas de los productos solicitados; cantidades múltiples quedan
para revisión.

1. Si el primer mensaje es un saludo o pregunta por disponibilidad con un
   enlace de Facebook Marketplace, responde una vez con el saludo configurado
   y pregunta qué plataforma le interesa.
2. Si el cliente nombra una plataforma del catálogo, manda su respuesta rápida
   exacta (por ejemplo `/netflix`, `/disney` o `/prime`). Si ya recibió la oferta
   de esa misma plataforma y la vuelve a mencionar antes de pasar a otro paso,
   guarda silencio y no repite el precio. También reconoce errores
   frecuentes como «neflix» por Netflix. Si falta una plantilla única para esa
   plataforma, no responde y pasa el chat al dueño.
   Con 1.10.79, Ajustes → Plataformas y precios centraliza tarifa COP,
   duración, alias y atajo. Las respuestas usan `{{precio}}` y `{{dias}}`.
   Si pide dos a diez plataformas con tarifa y plantilla aprobadas, suma sus
   valores enteros sin descuentos implícitos. Netflix 15.000 + Prime 9.000
   responde 24.000 por 30 días. No emite sumas parciales si faltan datos.
3. Un error de acceso o funcionamiento se reconoce como soporte: no manda una
   oferta ni precio y pasa el chat al dueño en silencio. Incluye reportes como
   «se salió Disney otra vez», «se volvió a salir», «Disney se cayó»,
   «me sacó de Netflix» o «se cerró la sesión», aunque también nombren una
   plataforma del catálogo.
   Los contactos marcados o etiquetados como Revendedor nunca reciben respuestas
   automáticas: el CRM desactiva la atención de IA para ellos y el dueño responde.
4. Si confirma interés tras la oferta con una frase o una confirmación breve
   como «dale», el CRM envía la respuesta rápida aprobada de proceso. Los atajos `/proceso`, `/pago` y `/nequi` son comandos internos: nunca deben enviarse como texto al cliente.
5. Si después de una oferta o del proceso pide un medio de pago o dice que va a
   pagar por Daviplata, manda `/pago`; si pide Nequi, manda `/nequi` y, si no
   existe, usa `/pago`. «¿A qué número?» y «¿A cuál número?» también solicitan
   `/pago` tras una oferta o el proceso; no se interpretan así sin ese contexto
   ni después de haber enviado el pago. Después pausa la IA para que el dueño
   revise la operación.
6. En preguntas informativas, responde solo con hechos explícitos del
   conocimiento aprobado. Si no entiende qué opción se pide, hace una pregunta
   neutral una vez. Si falta precio, stock o aprobación, o se trata de soporte,
   pago, entrega, renovación, credenciales o comprobantes, guarda silencio y
   pasa el chat al dueño; la Bandeja muestra un aviso con el motivo.

En producción el flujo se habilita para conversaciones individuales de todas
las líneas conectadas. Respeta el interruptor global y el de cada chat; una
conversación pausada por atención humana requiere que el dueño reactive su IA.
Al devolver el control, el CRM reenvía como turno únicamente la ráfaga entrante
que sigue pendiente para que el agente la evalúe con su contexto previo; no
reproduce el historial completo ni mensajes ya atendidos. El panel indica si se
encoló el turno o qué condición impide responder.
Una plataforma no reconocida nunca se cotiza por aproximación: el modelo puede
pedir una aclaración neutral y solo responde información explícita del
conocimiento aprobado. En el rol comercial, el perfil y las tarifas se releen
antes de cada turno. Si la consulta falla, no se usan ofertas cacheadas. Las
ofertas con stock y respuesta aprobados siguen siendo deterministas; las
preguntas informativas seguras sí usan el modelo configurado y consumen sus
tokens.

La revisión `1.10.68` incorpora las variantes reales y comprobaciones descritas
en [el análisis del 2 de noviembre](../../../docs/analisis-agente-2026-11-02.md).
Mantiene los precios aprobados, incluidos los $12.000 de `/disney` confirmados
por el propietario. Los agradecimientos no pausan la IA; un pago realizado o
un problema de acceso sí requieren revisión humana.

La revisión `1.10.70` analiza exclusivamente los chats individuales del
3 de noviembre, reconoce confirmaciones compuestas y nuevos pedidos de pago,
y protege recuperación de datos, renovaciones y reventa. El propietario vuelve
a habilitar el agente en las tres líneas el 4 de noviembre; se conservan las
pausas por conversación y se descartan trabajos antiguos antes de activarlo.
El análisis está en [la revisión del 4 de noviembre](../../../docs/analisis-agente-2026-11-04.md).

## Pruebas desde el CRM

La revisión `1.10.75`, aprobada el 6 de noviembre, amplía pagos por llave/giro,
esperas sin handoff, exclusiones de catálogo y reactivaciones para atención
humana. Bloquea reglas aprendidas basadas en marcadores o preguntas genéricas.
El CRM cancela con 409 `reply_superseded` una pregunta inicial ya contestada;
Nea ya omite los conflictos sin reintentar ni encolar ese texto. Se conservan
las variables de atención manual de WhatsApp 4 y todas las pausas individuales.

1. En Ajustes → IA, confirma Claude activo con su modelo guardado.
2. En Agente, revisa las instrucciones y el saludo. La plantilla
   **Asistente comercial** solo hace falta si quieres reemplazar las
   instrucciones guardadas. Los precios y condiciones que se envían deben estar
   en los atajos aprobados.
3. Para probar WhatsApp, enciende el interruptor en Agente. Desde un teléfono
   de cliente escribe a cualquiera de las líneas vinculadas al CRM y revisa la
   respuesta en la Bandeja. Si el chat está tomado por una persona, reactiva la
   IA de ese chat.
4. Envía un saludo con enlace de Marketplace, responde `Netflix`, luego `Sí, me
   interesa` y pide `el medio de pago` o `Nequi`; también prueba `Te voy a
   pagar por Daviplata`. Verifica que salgan los atajos guardados y que la IA
   se pause tras la respuesta de pago. Si consultas «¿tienes cuentas de Spoty?»
   con stock confirmado, Irene responde «Sí.» y usa únicamente la oferta
   aprobada de Spotify de un mes; no agrega precios o planes de varios meses.
   Si falta stock o la respuesta aprobada, guarda silencio y escala. `/reset`
   desde el teléfono tester borra la memoria de esa prueba en Nea, pero no
   elimina los mensajes del CRM.

El flujo atiende conversaciones individuales de todas las líneas. El seguimiento
proactivo de Nea se pospone 10 años porque esa versión no ofrece un interruptor
separado para deshabilitarlo.
Los recordatorios de ventas del CRM siguen siendo otra función. Audio requiere
un modelo de transcripción compatible: no se debe usar Claude como transcriptor
ni asumir que este piloto escucha notas de voz.

## Guía comercial del dueño

`scripts/import-commercial-guide.ts` permite cargar el documento aprobado sin
guardar su contenido privado en Git. Se bundlea con esbuild igual que el E2E y
se ejecuta en el contenedor pasando la ruta del Markdown. Sin `--apply` muestra
solo nombre, hash y tamaño. Con `--apply` conserva respaldo del perfil y una
copia del documento en `/data/agent-guides/<organización>/`, actualiza una misma
entrada de conocimiento y aplica el rol comercial sin alterar el interruptor,
nombre, tono ni saludo. Preserva instrucciones propias y añade las adaptaciones
de canal y la regla de escalar novedades no cubiertas.
La copia de consulta sustituye los importes hipotéticos del ejemplo por
marcadores para que el agente no los copie como tarifas. El original privado
se conserva íntegro; los precios reales deben estar en los atajos aprobados.
Con la guía comercial cargada, el flujo determinista permite las respuestas
rápidas configuradas y deriva las demás consultas al dueño. No depende de que
el modelo decida respetar la falta de catálogo. Los textos de las respuestas
rápidas nunca se añaden al prompt.

La guía viaja en el conocimiento de cada turno, sin entrenar pesos del modelo.
Editar el archivo original en el PC no modifica por sí solo la copia de la VPS:
hay que repetir la importación. El rol comercial relee el perfil cada turno;
los demás roles conservan su caché. Reiniciar
solo `agent` después de importar fuerza la lectura inmediata de la guía nueva.

## Operación

La cola y memoria de Nea viven en el volumen `nea_data`. Respáldalo junto con
el `.env` del servidor; las contraseñas no van en Git. Para suspender el piloto,
apaga Agente desde el CRM. Para retirar el servicio, detén `agent` y `agent-db`
sin borrar el volumen, y quita las variables BRAIN_* del entorno antes de
recrear el CRM. No uses `down -v` en el proyecto del CRM.
