# Piloto del agente Nea

El servicio Nea 2.0.2 recibe despachos del CRM y responde usando sus APIs.
Claude se configura una sola vez en Ajustes → IA; su llave permanece en el CRM.
El servicio y su PostgreSQL no publican puertos al host. Sus imágenes están
fijadas por digest en Compose y `agent.Dockerfile`. La MariaDB del CRM no cambia.

La imagen local `2.0.2-strbx-commercial.1` añade un guion por rol. En el flujo
comercial de prueba, las respuestas permitidas salen de atajos guardados y el
resto se deriva al dueño, sin llamar al modelo. Conserva sin modificar los
NUNCA, la privacidad y las reglas de handoff de Nea. La construcción falla si
cambia el punto de extensión esperado de la versión fijada.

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

El instalador guarda los secretos y un respaldo del `.env` con permisos 0600.
No muestra claves ni enciende el interruptor de atención. El destino de despacho
es `http://agent:8000/vocero/dispatch` y la salud `http://agent:8000/health`.
Son direcciones de la red Docker; el dueño no necesita abrirlas en el navegador.
Conserva el complemento Compose en futuras actualizaciones de estos servicios.

`AGENT_AUTO_REPLY_ALLOWLIST` limita la entrada y la salida en el CRM.
`NEA_ALLOWED_WA_IDS` limita además Nea. Si el teléfono aparece con una identidad
LID/BSUID, agrega esa identidad canónica a `NEA_ALLOWED_WA_IDS` en el servidor
sin ampliar la lista de teléfonos del CRM. El Laboratorio omite estas listas
porque sus conversaciones están marcadas como prueba y jamás salen a WhatsApp.

## Flujo automático de Netflix

Con la guía comercial cargada, el agente comercial usa las respuestas rápidas
que ya están guardadas en **Ajustes → Respuestas rápidas**. El perfil del agente
solo entrega al servicio los atajos relacionados con Netflix, proceso, pago o
Nequi; sus textos no se incorporan al prompt del modelo.

1. Si el primer mensaje es un saludo o pregunta por disponibilidad con un
   enlace de Facebook Marketplace, responde una vez con el saludo configurado
   y pregunta qué plataforma le interesa.
2. Si el cliente elige Netflix, manda el cuerpo guardado en `/netflix` (o el
   único atajo que contenga Netflix).
3. Si confirma interés tras esa respuesta, manda `/proceso`.
4. Si luego solicita el medio de pago, manda `/pago`; si pide Nequi, manda
   `/nequi` y, si no existe, intenta `/pago`. Después pausa la IA para que el
   dueño revise la operación.
5. Para otras plataformas, respuestas ambiguas, medios de pago no configurados
   o cualquier texto fuera de esos pasos, no manda un mensaje y pasa el chat al
   dueño. No inventa ni modifica plantillas.

El piloto sigue limitado a la allowlist del número de pruebas. Los atajos se
releen con el perfil del agente; los cambios pueden tardar hasta cinco minutos.
El flujo determinista no hace llamadas pagadas al modelo.

## Pruebas desde el CRM

1. En Ajustes → IA, confirma Claude activo con su modelo guardado.
2. En Agente, revisa las instrucciones y el saludo. La plantilla
   **Asistente comercial** solo hace falta si quieres reemplazar las
   instrucciones guardadas. Los precios y condiciones que se envían deben estar
   en los atajos aprobados.
3. Para probar WhatsApp, enciende el interruptor en Agente. Desde el teléfono
   de prueba, escribe a una línea vinculada al CRM y revisa la respuesta en la
   Bandeja. Si el chat está tomado por una persona, reactiva la IA de ese chat.
4. Envía un saludo con enlace de Marketplace, responde `Netflix`, luego `Sí, me
   interesa` y pide `el medio de pago` o `Nequi`. Verifica que salgan los atajos
   guardados y que la IA se pause tras la respuesta de pago. Una respuesta
   `Spotify` debe quedar sin mensaje del bot y pasar a atención humana. `/reset`
   desde el teléfono tester borra la memoria de esa prueba en Nea, pero no
   elimina los mensajes del CRM.

El piloto no atiende otros teléfonos. El seguimiento proactivo de Nea se pospone
10 años porque esa versión no ofrece un interruptor separado para deshabilitarlo.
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
hay que repetir la importación. Nea relee el perfil cada cinco minutos; reiniciar
solo `agent` después de importar fuerza la lectura inmediata de la guía nueva.

## Operación

La cola y memoria de Nea viven en el volumen `nea_data`. Respáldalo junto con
el `.env` del servidor; las contraseñas no van en Git. Para suspender el piloto,
apaga Agente desde el CRM. Para retirar el servicio, detén `agent` y `agent-db`
sin borrar el volumen, y quita las variables BRAIN_* del entorno antes de
recrear el CRM. No uses `down -v` en el proyecto del CRM.
