# Piloto del agente Nea

El servicio Nea 2.0.2 recibe despachos del CRM y responde usando sus APIs.
Claude se configura una sola vez en Ajustes → IA; su llave permanece en el CRM.
El servicio y su PostgreSQL no publican puertos al host. Sus imágenes están
fijadas por digest en Compose y `agent.Dockerfile`. La MariaDB del CRM no cambia.

La imagen local `2.0.2-strbx-commercial.1` añade un guion por rol: el comercial
responde a la plataforma ya nombrada y escala datos faltantes, en vez de usar
el guion inicial de calificación/citas. Conserva sin modificar los NUNCA, la
privacidad y las reglas de handoff de Nea. La construcción falla si cambia el
punto de extensión esperado de la versión fijada.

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

## Pruebas desde el CRM

1. En Ajustes → IA, confirma Claude activo con su modelo guardado.
2. En Agente, revisa las instrucciones, saludo y conocimiento del negocio.
   La plantilla **Asistente comercial** sirve para consultas de productos;
   cárgala solo si quieres reemplazar las instrucciones guardadas. Los precios
   y condiciones deben estar en el conocimiento aprobado.
3. En Laboratorio, pulsa **Correr evaluación**. Puedes hacerlo con el interruptor
   del agente apagado. Revisa las conversaciones y los hallazgos: se guardan
   dentro del CRM sin enviar nada a teléfonos reales.
4. Para probar WhatsApp, enciende el interruptor en Agente. Desde el teléfono
   de prueba, escribe a una línea vinculada al CRM y revisa la respuesta en la
   Bandeja. Si el chat está tomado por una persona, reactiva la IA de ese chat.
5. Prueba un saludo, una consulta cubierta por el conocimiento y «quiero hablar
   con una persona». El último caso debe pausar la IA y mostrar atención humana.
   Para repetir, reactiva la IA del chat. `/reset` desde el teléfono tester borra
   la memoria de esa prueba en Nea, pero no elimina los mensajes del CRM.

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
marcadores para que el modelo no los copie como tarifas. El original privado
se conserva íntegro; los precios reales deben cargarse como conocimiento aprobado.
Si ese bloque de procedimientos es el único conocimiento, un control previo al
modelo permite el saludo una vez y deriva las demás consultas al dueño. No
depende de que el modelo decida respetar la falta de catálogo. Al añadir entradas
aprobadas independientes vuelve el agente normal, sujeto a las reglas de la guía.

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
