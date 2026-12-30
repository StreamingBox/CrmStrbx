# Operación de Strbx CRM en una VPS

Guía de instalación y operación para Ubuntu con Docker Compose, MariaDB externa
y Caddy compartido. No pongas credenciales en este archivo ni en Git.

## Seguridad — 1.11.32

La app se construye con Node 22.24.0 y el proxy compartido usa Caddy 2.11.9.
Actualiza ambos componentes desde sus archivos Compose versionados; el CRM
añade `Content-Security-Policy` mínima (`object-src 'none'`, `base-uri 'self'`
y `frame-ancestors 'none'`), `X-Frame-Options`, `X-Content-Type-Options`,
`Referrer-Policy` y HSTS. HSTS se limita al host actual, sin `includeSubDomains`.

Dependabot revisa semanalmente npm, Cargo, GitHub Actions y las imágenes Docker,
con siete días de enfriamiento para actualizaciones de versión (las actualizaciones
de seguridad no se retrasan).
El CI falla ante vulnerabilidades críticas de runtime, y audita Cargo en cada
PR. `pnpm audit --prod` reporta tres advisories altos: dos de `extract-zip`,
cuya función se reemplazó por un parche local que rechaza extraer archivos, y
uno de Zod 3 bajo `chromium-bidi`. Este último no tiene una corrección upstream
compatible; no se oculta ni se cuenta como corregido. `PUPPETEER_SKIP_DOWNLOAD=true`
impide bajar Chromium durante la instalación, pero el código/dependencias
heredadas siguen en el repositorio y requieren una retirada separada después
de confirmar que ninguna línea usa ese transporte.

## Estructura del servidor

```text
/opt/strbx/
├── proxy/                  # Un Caddy compartido por todos los sitios
└── sites/
    └── crm/                # Clon de StreamingBox/CrmStrbx y su .env

/srv/strbx/data/
├── proxy/caddy/            # Certificados y estado de Caddy
└── crm/app/                # Sesiones QR y archivos persistentes del CRM
```

Cada sitio tiene su Compose y su propia red interna. Solo las aplicaciones que
sirven web se conectan también a la red Docker externa `strbx_proxy`, con un
alias único. Los puertos públicos 80/443 pertenecen al Caddy compartido; las
apps no publican puertos al host.

Para añadir el agente externo Nea con Claude u otro proveedor ya configurado,
consulta [el piloto del agente](crm/AGENT.md). Su complemento opcional instala
Nea y un PostgreSQL propio para su memoria/cola; no cambia la MariaDB del CRM.

## Persistencia

- Los registros del CRM usan la MariaDB/MySQL externa indicada en
  `DATABASE_URL`. Este Compose no arranca una base PostgreSQL ni MariaDB local.
- La carpeta `/srv/strbx/data/crm/app` se monta como `/data` y conserva la
  sesión de WhatsApp Web y los archivos multimedia/logo. Esos binarios y la
  sesión no se guardan dentro de MariaDB. Para adjuntos se puede configurar un
  bucket S3-compatible.
- La base de datos PostgreSQL de una instalación anterior puede conservarse
  temporalmente como origen/rollback; no la elimines hasta validar el corte y
  tener autorización para retirar los datos anteriores.

## Suspender una línea QR restringida

Desde 1.10.69, la renovación del QR y las reconexiones consecutivas fallidas
tienen un máximo de tres reintentos. Agotarlos desactiva `auto_connect`; un estado
explícito de bloqueo detiene la sesión inmediatamente. No hay reintento por
navegación ni después de reiniciar mientras esa preferencia siga desactivada.
Si la cuenta vuelve a ser restringida, conserva la suspensión sin fecha de fin
hasta revisar el teléfono; estos límites no garantizan aceptación del conector.

Desde 1.10.61, `WHATSAPP_WEB_SUSPENDED_ACCOUNTS` permite detener únicamente una
cuenta QR. Configura en `.env` su ID y su teléfono internacional, separados por
coma. El ID bloquea tareas existentes y el teléfono evita reañadir el mismo
número con otra cuenta. Aplica la configuración recreando solo `app` con los
archivos Compose de este despliegue. Ajustes muestra la cuenta suspendida y el
servidor rechaza su conexión, despacho al bot y envío. Sus recordatorios pasan
a revisión. Cuando esa misma cuenta vuelve a estar conectada y lista, el CRM
reanuda solo los recordatorios bloqueados por la suspensión cuya fecha de aviso
todavía es hoy o futura y que no han vencido. Los avisos con fecha pasada, las
líneas manuales/suspendidas y los envíos de resultado incierto siguen en revisión;
no se libera un atraso masivo ni se reenvía algo que pudo haber salido.

Conserva LocalAuth y la base de datos; una restricción de cuenta no se levanta
borrando caché. Atiende en la app oficial según lo que WhatsApp permita y revisa
el estado de la cuenta antes de reactivar. Quitar la variable no habilita por sí solo
`auto_connect`; la decisión de volver a vincular debe ser explícita. No cambies
el transporte global a Meta con las credenciales de un número diferente.

### Atención manual sin acceso a Meta

`WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS` admite IDs y teléfonos separados por coma.
Detiene agente, saludos y recordatorios, pero permite conectar explícitamente
para recibir y responder chats individuales con entrantes anteriores. No inicia
chats ni envía a grupos. Un fallo requiere revisión y otro inicio manual; no
se reabre Chromium en bucle ni se restaura esa sesión al arrancar el servidor.
En ese modo se usa el User-Agent nativo y se carga WhatsApp Web actual sin
caché HTML. Se omiten barridos de chats, fotos y stickers al conectar; el refresco
individual a petición sigue disponible. No se borra LocalAuth.

Si una suspensión tiene `WHATSAPP_WEB_SUSPENDED_UNTIL` con fecha ISO y zona
explícita, pasado ese momento se habilita conectar, manteniendo atención manual.
Una fecha inválida/sin zona o vacía conserva la suspensión. La fecha del CRM no
demuestra que WhatsApp levantó su restricción: el dueño lo comprueba en Business
antes de escanear. No activar auto_connect ni reanudar recordatorios antiguos
para esa prueba. La recepción real y la ausencia de nuevas sanciones deben
observarse; el modo manual no garantiza aceptación del conector QR.

## Requisitos previos

1. Ubuntu con Docker Engine y el complemento Docker Compose.
2. DNS del dominio apuntando a la IP pública de esta VPS.
3. Base MariaDB creada en el proveedor y usuario con permisos sobre esa base.
4. Acceso remoto a MariaDB autorizado solo para la IP pública de la VPS.

En Hostinger, crea el permiso en **Websites → Dashboard → Remote MySQL**:
añade la IP de la VPS y selecciona la base que usará el CRM. No uses la opción
de permitir cualquier IP. La guía oficial está
[aquí](https://www.hostinger.com/support/1583546-how-to-set-up-remote-mysql-access-in-hostinger/).

## Primera instalación

Clona el repositorio en `/opt/strbx/sites/crm` y crea la carpeta persistente:

```bash
git clone https://github.com/StreamingBox/CrmStrbx.git /opt/strbx/sites/crm
install -d -m 0750 /srv/strbx/data/crm/app
cd /opt/strbx/sites/crm
cp .env.example .env
chmod 600 .env
```

Edita `.env` en el servidor. Completa como mínimo:

```dotenv
APP_BASE_URL=https://crm.tudominio.com
DOMAIN=crm.tudominio.com
DATABASE_URL=mysql://usuario:contraseña_codificada@host:3306/base
WHATSAPP_TRANSPORT=web
WHATSAPP_WEB_DATA_PATH=/data/whatsapp-web
```

Codifica los caracteres especiales de usuario/contraseña según el formato de
URL. No imprimas la URL en logs ni la pegues en tickets o commits.

Levanta la red compartida una sola vez, si todavía no existe, y arranca Caddy:

```bash
docker network inspect strbx_proxy >/dev/null 2>&1 || docker network create strbx_proxy
cd /opt/strbx/proxy
docker compose -f compose.yml up -d
```

Desde el directorio del CRM, valida la configuración e inicia la aplicación:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml config --quiet
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml up -d --build app
curl -fsS https://crm.tudominio.com/api/health
```

Las migraciones de esquema MariaDB se aplican al arrancar el contenedor. La
respuesta de `/api/health` debe indicar `"ok":true`.

### Sincronizar los contactos con Google

Después de desplegar la versión que incluye la migración 047, agrega
`GOOGLE_CONTACTS_SYNC=on` al `.env` del CRM y recrea el contenedor. En
Contactos, el propietario conecta una cuenta Google con un cliente OAuth de
tipo Aplicación web. La URI autorizada exacta es
`https://<dominio-del-crm>/api/google-contacts/callback`; debe coincidir con
`APP_BASE_URL` y estar registrada en Google Cloud. Solo se sincronizan
contactos individuales con teléfono internacional válido; grupos y números
ambiguos se omiten. Los secretos OAuth quedan cifrados en MariaDB y
desconectar no elimina los contactos ya creados en Google.

### Activar el saludo inicial de Marketplace

Tras aplicar `0012_marketplace_greeting`, configura el campo **Saludo** de Agente o la
respuesta rápida `/saludo` y añade `MARKETPLACE_GREETING=on` al `.env` del CRM.
Recrea la app con Compose. El estado y el texto aparecen en Agente.

Esta automatización de texto guardado no necesita un cerebro ni una llave de IA.
Se aplica a primeras consultas genéricas con enlace de Marketplace en chats
individuales de WhatsApp Web, independientemente del piloto del agente de IA.
No revisa chats antiguos al activarla. Cada intención conserva su línea original;
una entrega incierta queda para revisión, sin reenvío automático.

## Actualizar el CRM

### Línea sin Chromium en operación normal — 1.11.37

La línea **+57 324 776 0836** ya no se opera como piloto. El conector procesa
el flujo normal del CRM y arranca su sesión persistente automáticamente. Para
actualizar la app y el conector, conserva `/srv/strbx/data/crm/whatsapp-rust`
y `/srv/strbx/sites/crm/whatsapp-rust/sesion.key`; no elimines ni recrees esos
datos. No se requiere migración de MariaDB ni un nuevo QR si el estado tras el
despliegue queda `ready`.

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.37
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust up -d --no-deps app whatsapp-rust
curl -fsS https://crm.strbx.com.co/api/health
```

Verifica `/api/health` y el estado de `whatsapp-rust` (`ready`, teléfono
esperado y sin QR). Si WhatsApp solicita vincular de nuevo, usa el QR de
Configuración → WhatsApp; nunca borres el volumen de sesión para intentar
recuperarla.

### Fotos de perfil en líneas sin Chromium — 1.11.34

Al desplegar `1.11.34`, reconstruye la app y la imagen `strbx-rust` desde el mismo release, y recrea solo la app y los conectores `whatsapp-2` y `whatsapp-4` (más el piloto si está activo). Los servicios consultan las fotos a petición y el CRM las guarda en su volumen privado. **Conserva los volúmenes `/datos` de los conectores:** ahí viven las sesiones QR cifradas. No se necesita migración de MariaDB.

### Enrutamiento de recibos de lectura — 1.11.31

Al marcar conversaciones leídas, la app identifica el conector migrado por el
ID de la línea y su número configurado. El teléfono del cliente no se usa para
validar la línea. Después de publicar este arreglo, vuelve a ejecutar «Marcar
como leídas» para reintentar los chats que quedaron pendientes.

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.31
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  build whatsapp-2 whatsapp-4
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust up -d --no-deps app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  up -d --no-deps whatsapp-2 whatsapp-4
curl -fsS https://crm.strbx.com.co/api/health
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml ps
```

### Sincronización de lectura con WhatsApp — 1.11.30

La Bandeja envía los recibos de lectura a la línea que recibió los mensajes.
Si la línea no confirma, el chat queda pendiente en el CRM y puede reintentarse.
El despliegue actualiza la app y los conectores Rust de WhatsApp 2 y 4; conserva
las sesiones persistentes y no requiere volver a escanear los QR.

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.30
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  build whatsapp-2 whatsapp-4
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust up -d --no-deps app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  up -d --no-deps whatsapp-2 whatsapp-4
curl -fsS https://crm.strbx.com.co/api/health
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml ps
```

### Diagnóstico seguro de mensajes rechazados en líneas sin Chromium — 1.11.29

El conector registra únicamente los nombres de los campos que el CRM rechazó
con HTTP 422. No registra texto, teléfonos, JID ni contenido de adjuntos. Si
aparece un rechazo, conserva el error para no dar por confirmada la entrega y
deja la causa exacta en el log del conector.

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.29
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  build whatsapp-2 whatsapp-4
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust up -d --no-deps app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  up -d --no-deps whatsapp-2 whatsapp-4
curl -fsS https://crm.strbx.com.co/api/health
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml ps
```

Las sesiones persistentes de WhatsApp 2 y 4 se conservan. No hay que
escanear los QR de nuevo.

### Reacciones en líneas sin Chromium — 1.11.28

Las reacciones de WhatsApp 2 y 4 salen por el servicio Rust de la línea del
chat. Al publicar esta versión, reconstruye la app y ambos conectores; los
volúmenes de sesión se conservan y no hay que volver a escanear los QR.

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.28
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  build whatsapp-2 whatsapp-4
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust up -d --no-deps app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  up -d --no-deps whatsapp-2 whatsapp-4
curl -fsS https://crm.strbx.com.co/api/health
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml ps
```

Comprueba que `app`, `whatsapp-rust`, `whatsapp-2` y `whatsapp-4` estén sanos.
No borres ni recrees los directorios persistentes de sesión.

### Estado correcto de las líneas sin Chromium — 1.11.27

El panel consulta tanto el piloto como las líneas migradas. Al actualizar el
CRM, el overlay `docker-compose.whatsapp-migracion.yml` es obligatorio para
pasar a la app el mapa y los tokens de WhatsApp 2 y 4; si se omite, aparecen
errores de estado aunque los conectores estén saludables.

### Stickers en WhatsApp 2 y 4 sin Chromium — 1.11.26

Permite enviar stickers WebP estáticos de hasta 100 KiB y animados de hasta
500 KiB desde las líneas Rust. WhatsApp 2 y 4 usan un Compose de migración
separado; por eso se reconstruyen explícitamente junto con la app y el servicio
piloto. No requiere migración de MariaDB ni volver a escanear QR. Las sesiones
persistentes de cada línea deben conservarse.

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.27
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  build whatsapp-2 whatsapp-4
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  -f deploy/vps/crm/docker-compose.whatsapp-migracion.yml \
  --profile whatsapp-rust up -d --no-deps app whatsapp-rust
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml \
  up -d --no-deps whatsapp-2 whatsapp-4
curl -fsS https://crm.strbx.com.co/api/health
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f deploy/vps/crm/docker-compose.whatsapp-sin-chromium.yml ps
```

Comprueba que `app`, `whatsapp-rust`, `whatsapp-2` y `whatsapp-4` queden sanos.
No elimines `/srv/strbx/data/crm/whatsapp-rust`,
`/srv/strbx/data/crm/whatsapp-observacion/wa2` ni
`/srv/strbx/data/crm/whatsapp-observacion/wa4`.

### Fallar cerrado cuando Irene no tiene árbol comercial — 1.11.8

Si falta el bloque del árbol en el perfil comercial, Irene guarda silencio y
deja el turno para atención humana; no recurre al modelo abierto. Sin migración;
recrea `app` y `agent`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.8
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE \
  --build-arg RUN_AGENT_TESTS=false app agent
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent
curl -fsS https://crm.strbx.com.co/api/health
```

### Respuestas comerciales ceñidas al árbol — 1.11.7

Irene no propone plataformas que el cliente no nombró, improvisa preguntas ni
redacta promesas de revisión por el dueño. Si la consulta no coincide con una rama aprobada (por
ejemplo, «de fútbol» sin indicar plataforma), guarda silencio y deja el chat en
atención humana. El CRM bloquea también las promesas indirectas antes de guardar
o enviar. Sin migración; recrea `app` y `agent`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.7
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE \
  --build-arg RUN_AGENT_TESTS=false app agent
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent
curl -fsS https://crm.strbx.com.co/api/health
```

### Reactivar chats cuando el cliente vuelve a escribir — 1.11.6

Una respuesta manual ya no deja el chat detenido para siempre: el siguiente
mensaje nuevo del cliente reactiva Irene si el último control fue una respuesta
humana, o si la conversación quedó apagada por el antiguo modo manual. Una pausa
explícita posterior y los handoffs de soporte/modelo/pago/renovación siguen
requiriendo que el operador los retome. Se procesa solo el mensaje nuevo; no se
reproduce el historial. Sin migración; recrea solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.6
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
curl -fsS https://crm.strbx.com.co/api/health
```

### Confirmar disponibilidad de Spotify — 1.11.5

Cuando el cliente pregunta si hay o manejan Spotify/Spoty, Irene inicia con
«Sí.» y continúa con la respuesta rápida aprobada del plan de un mes. La
confirmación depende de stock vigente, tarifa y plantilla; si falta alguno, el
agente guarda silencio y escala. No agrega precios ni planes de varios meses.
Sin migración; recrea `app` y `agent`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.5
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg RUN_AGENT_TESTS=false \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app agent
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent
curl -fsS https://crm.strbx.com.co/api/health
```

### Conteos de stock visibles en ventas — 1.11.4

El selector vuelve a mostrar la cantidad disponible de cada plataforma. Los
conteos se consultan en segundo plano dentro de una única sesión de Streaming
Box, con hasta cuatro consultas simultáneas, para que el modal no espere a que
termine el inventario. Al elegir una plataforma, se vuelve a consultar su
inventario antes de vender. Sin migración; recrea solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.4
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
curl -fsS https://crm.strbx.com.co/api/health
```

### Ventas, renovaciones y continuidad del agente — 1.11.0

Despliega primero Streaming Box `1.1.5` con la migración
`069_admin_operation_idempotency`. Antes de habilitar ventas, el CRM consulta
`/admin/crm/operations-capabilities`; necesita recibir
`inventorySale: true`, `renewal: true` y `encryptedReplay: true`. Si la API no
confirma las tres capacidades, el CRM bloquea la operación antes del cobro.

Luego despliega CRM `1.11.0`. Al iniciar, aplica las migraciones aditivas
`0027_same_vapor` y `0028_reliable_agent_turns`. La primera conserva las
operaciones de venta/renovación con una clave compartida por CRM y Streaming
Box; una entrega incierta queda para revisión y nunca vuelve a cobrar o enviar
automáticamente. El texto de entrega se mantiene cifrado hasta 30 minutos y se
purga al registrar la operación o vencer el plazo.

La segunda registra a qué turno corresponde cada respuesta. Si el agente acepta
un despacho y no hay respuesta en 10 minutos, CRM lo reintenta hasta dos veces;
si sigue sin responder, pausa la IA y pasa el chat a atención humana. Las filas
históricas quedan inactivas. Para la imagen opcional de Nea, usa la base `2.0.2`
con el parche Strbx `.21`; no cambia la versión principal del CRM ni del API.

### Escalado silencioso ante dudas de garantía — 1.11.3

Una pregunta o reclamo sobre garantía durante una venta se deja para el dueño,
sin responder afirmativamente ni explicar el escalado. Si el modelo intenta
retractarse de un precio, garantía o condición comercial, el texto se bloquea
antes de enviarse; CRM pausa la IA y registra la atención humana. Actualiza
CRM e Irene juntos. No requiere migración:

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.3
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app agent
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent
curl -fsS https://crm.strbx.com.co/api/health
```

### Consulta de ventas más rápida y Disney con ESPN — 1.11.2

El modal deja de esperar el inventario de cada plataforma para abrirse. Valida
administrador y carga plataformas/precios en una sesión de Streaming Box; solo
consulta el inventario de la plataforma que el operador elige. La venta conserva
su validación de stock y de operación en el servidor. Irene reconoce Disney con
ESPN como el mismo producto Disney configurado, no como un combo. No requiere
migración; recrea `app` y `agent`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.11.2
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app agent
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent
curl -fsS https://crm.strbx.com.co/api/health
```

### Irene y escalado silencioso — 1.11.1

Actualiza CRM y el servicio del agente juntos. Al iniciar, CRM aplica la
migración `0029_irene_agent_identity`, cambia los perfiles predeterminados a
Irene y conserva los nombres personalizados. La imagen del agente usa el
parche Strbx `.22`: reemplaza la instrucción heredada de handoff para que sea
interna, bloquea anuncios de transferencia y evita que comandos como `/proceso`
se filtren al chat; las respuestas rápidas aprobadas siguen enviándose por el
CRM. Mantiene el proveedor/modelo configurado en Ajustes → IA. Antes de recrear los
contenedores, respalda MariaDB y el volumen `nea_data`; no elimines ese volumen.

### Recordatorios agrupados por conversación — 1.10.148

El worker agrupa los recordatorios pendientes, vigentes y listos del mismo chat
individual de WhatsApp y de la misma línea de origen. Valida cada pedido con
Streaming Box y manda una sola lista con las plataformas y sus fechas resaltadas
en negrilla de WhatsApp. La agrupación se aplica también a filas históricas que
sigan pendientes; las ya enviadas no se pueden combinar. Si falla alguna
validación, no se envía una lista incompleta y las cuentas sin confirmar quedan
para revisión. No requiere migración; recrear solo `app`.

### Usar el ID de suscripción al renovar — 1.10.147

El endpoint de Streaming Box renueva por el ID de suscripción. El perfil del
cliente conserva separado el ID del pedido para registrar el historial y manda
el ID de suscripción al renovar. Sin migración; respalda la imagen anterior y
recrea solo `app` con los mismos comandos de 1.10.146.

### Renovar la cuenta activa del cliente — 1.10.146

Desde el perfil del cliente, **Renovar** usa el pedido y la suscripción que ya
está usando. Streaming Box confirma la renovación y devuelve el nuevo
vencimiento y el mensaje/listado completo de entrega; el CRM registra ese
vencimiento y programa el siguiente recordatorio, y después envía el mensaje
devuelto a la conversación. No selecciona otra cuenta de inventario. Sin
migración; respalda la imagen anterior y recrea solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.146
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d --build app
curl -fsS https://crm.strbx.com.co/api/health
```

### Fechas de renovación en Códigos — 1.10.145

Si Streaming Box renueva una suscripción conservando su ID, actualiza el
vencimiento asociado al chat y programa el nuevo recordatorio. Los reintentos
del mismo pedido son idempotentes. Sin migración; actualiza solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.145
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d --build app
curl -fsS https://crm.strbx.com.co/api/health
```

### Inicio y resultados resumidos — 1.10.144

El CRM abre en un resumen del negocio. Resultados ofrece pestañas para ventas,
renovaciones, anuncios y actividad del agente, conservando el filtro de periodo.
No requiere migración ni cambios al agente. Actualiza solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.144
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d --build app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml ps app
curl -fsS https://crm.strbx.com.co/api/health
```

### Reacciones visibles al volver al chat — 1.10.143

Al abrir un chat, el CRM vuelve a consultar en bloque las reacciones de los
mensajes cargados directamente en WhatsApp Web. No requiere migración ni
reiniciar el conector; respalda la imagen anterior y recrea solo `app`,
conservando las sesiones.

### Paleta azul cálida — 1.10.142

La paleta reemplaza los tonos verdes de las superficies por azules pizarra
suaves y reduce la saturación del acento y las burbujas. Conserva los colores
semánticos de estados. No requiere migración; respalda la imagen anterior y
recrea solo `app`, sin reiniciar WhatsApp-Rust ni tocar sus sesiones.

### Colores y lectura de la bandeja — 1.10.141

La actualización renueva la paleta clara y oscura, la presentación de la
bandeja y el control de velocidad de los audios. No requiere migraciones.
Respalda la imagen anterior y recrea solo `app`; conserva el servicio Rust y
las sesiones WhatsApp sin reiniciarlos.

### Archivos entrantes de la línea Rust — 1.10.140

La línea recibe imágenes, audios, videos, documentos y stickers individuales de
hasta 16 MiB. Los archivos disponibles pueden ser entregados al agente según
sus capacidades y reglas. Permite enviar imágenes, audios, videos y documentos
de hasta 16 MiB; los stickers salientes permanecen pendientes.

Esta versión requiere reconstruir `app` y `whatsapp-rust`. Respaldar ambas
imágenes y la base cifrada de la sesión antes de recrear los dos contenedores.
No borrar ni reemplazar el volumen `/srv/strbx/data/crm/whatsapp-rust`.

### Línea sin Chromium: recuperación de chats — 1.10.139

La recuperación de conversaciones creadas en la versión manual comprueba el
último control explícito del chat. Un cambio global del agente no cuenta como
pausa individual. El despliegue actualiza solo `app` y conserva el respaldo de
la imagen `strbx-crm:pre-1.10.139` y la sesión del conector Rust.

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.139
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust up -d --no-deps app
curl -fsS https://crm.strbx.com.co/api/health
```

### Línea sin Chromium: automatizaciones — 1.10.138

Los mensajes individuales de texto de **+57 324 776 0836** ahora usan las
automatizaciones que ya estén activas en el CRM: agente, saludo, aviso de
ausencia, códigos y recordatorios. Se respetan pausas por chat/contacto,
atención humana, reglas comerciales y validación de pedido por API. Los
recordatorios fallidos por la restricción del modo manual solo se recuperan si
son futuros, la sesión Rust confirma el número vinculado y la API confirma el
pedido activo.

Para aplicar el cambio, actualiza la app únicamente. No recrees ni reinicies
`whatsapp-rust`: su sesión cifrada y el QR ya vinculado permanecen intactos.
No requiere migración. Los grupos y archivos siguen fuera del piloto.

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.138
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust up -d --no-deps app
curl -fsS https://crm.strbx.com.co/api/health
```

### Conectar la nueva línea sin Chromium — 1.10.137 (versión inicial)

La función añade una tarjeta en **Configuración → WhatsApp** para vincular
**+57 324 776 0836** por el servicio aislado WhatsApp-Rust. La Bandeja recibe
mensajes directos de texto y las respuestas manuales salen por la sesión de esa
línea. En la versión inicial, el agente, los saludos y los recordatorios estaban
apagados para ella; 1.10.138 integra sus chats al flujo habitual del CRM.
Las sesiones Chromium existentes siguen con su conector `web`.

Antes de iniciar el servicio, crea su directorio privado y una llave SQLCipher
única. Agrega dos secretos distintos al `.env` del CRM: el primero autoriza al
CRM a llamar al servicio; el segundo autoriza al servicio a enviar entrantes al
CRM. No reutilices ni publiques estos secretos.

```bash
cd /opt/strbx/sites/crm
install -d -m 0700 -o 65532 -g 65532 /srv/strbx/data/crm/whatsapp-rust
install -d -m 0700 /srv/strbx/sites/crm/whatsapp-rust
umask 077
openssl rand -hex 32 > /srv/strbx/sites/crm/whatsapp-rust/sesion.key
chown 65532:65532 /srv/strbx/sites/crm/whatsapp-rust/sesion.key
chmod 0400 /srv/strbx/sites/crm/whatsapp-rust/sesion.key
```

En `/opt/strbx/sites/crm/.env` configura `WHATSAPP_RUST_ENABLED=on`,
`WHATSAPP_RUST_URL=http://whatsapp-rust:8080`, y agrega valores distintos para
`WHATSAPP_RUST_API_TOKEN` y `WHATSAPP_RUST_CRM_TOKEN` (cada uno debe tener 32 o
más caracteres aleatorios). Después valida y levanta la app con el perfil del
servicio:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.137
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml \
  --profile whatsapp-rust up -d --build app whatsapp-rust
curl -fsS https://crm.strbx.com.co/api/health
```

La primera construcción Rust puede tardar. En el CRM abre **Configuración →
WhatsApp**, elige **Conectar esta línea** y escanea el QR desde **WhatsApp →
Dispositivos vinculados** del teléfono **+57 324 776 0836**. El panel verifica
el número antes de aceptarlo. Solo los mensajes nuevos posteriores al vínculo
aparecen en la Bandeja; el piloto no sincroniza historial, multimedia ni grupos.

No inicies la app si no se configuraron los dos tokens y el archivo de llave.
Conserva ese archivo: sin él no puede abrirse la sesión guardada.

### Excluir recordatorios de CapCut Pro (1 Dispositivo) — 1.10.136

No se programan ni envían recordatorios de renovación para **CapCut Pro - (1 Dispositivo)**. El worker omite los existentes pendientes o en revisión antes de tomar otro envío. No requiere migración ni cambios del agente; recrea solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.136
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
curl -fsS https://crm.strbx.com.co/api/health
```

### Comprensión segura del agente y avisos de escalado — 1.10.134

El agente responde preguntas informativas con datos expresos de la guía
aprobada, comprende mejor sinónimos y mensajes en ráfaga, y pide aclaración
antes de cotizar una opción ambigua. Precios, stock, pagos, soporte,
renovaciones, comprobantes, preguntas personales de cuenta y pagos ambiguos
conservan sus guardas. Las preguntas generales de producto siguen al modelo con
la guía aprobada. La Bandeja muestra quién pasó a atención humana y el motivo,
con un aviso sonoro que respeta el control de notificaciones. Se mantienen las exclusiones
de recordatorios para ChatGPT Cuenta Personal - Sin garantía, YouTube Music,
YouTube Premium y las suscripciones bloqueadas por ID. Sin migración; recrea
`app` y `agent`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.134
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build \
  --build-arg RUN_AGENT_TESTS=false \
  --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE agent
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent-db agent
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml ps app agent
curl -fsS https://crm.strbx.com.co/api/health
```

### Validar pedido antes de enviar recordatorios — 1.10.132

Antes de enviar, el CRM consulta la API administrativa de Streaming Box con la
credencial cifrada que ya se guarda en **Códigos**. Confirma pedido, código,
suscripción y estado `active`; vencidos, cancelados, pendientes o ausentes se
omiten. Una respuesta incierta queda para revisión y nunca envía el aviso. La
comprobación es de solo lectura y no requiere migración; recrear solo `app`.
Configura primero la credencial administrativa de Streaming Box en Códigos para
que el worker pueda verificar pedidos. En Soporte desde el chat, el CRM también
identifica sus cuentas activas asociadas: completa la única coincidencia, deja
elegir si hay varias y mantiene la opción de introducir el ID manualmente.

### Cuentas activas en el selector de códigos — 1.10.131

El selector **Cuentas de esta conversación** solo muestra suscripciones cuyo vencimiento sea hoy o posterior, calculado con la fecha de Bogotá. No requiere migración; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.131
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file /opt/strbx/sites/crm/.env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Logos de plataformas y elección manual del tipo Netflix — 1.10.130

Los botones de códigos muestran logos SVG locales de ChatGPT, Spotify, Netflix,
Prime Video, Disney+, YouTube y Apple TV. Al elegir una cuenta Netflix, el panel
solo completa la cuenta y espera a que el operador seleccione Inicio, Aprobar o
Temporal; para las demás plataformas conserva la consulta automática. No requiere
migración; recrear solo `app`.

### Catálogo exclusivo de códigos y selección por cuenta — 1.10.129

El panel vuelve a mostrar solo las seis plataformas con flujo de código ya
configurado y Apple TV. Seleccionar Disney Premium u otra variante comercial
reconocida elige la ruta de código correspondiente. No usa el catálogo general
de ventas. Sin migración ni cambios al agente; recrear solo `app`.

### Solicitud directa de códigos por cuenta — 1.10.128

El selector de cuenta completa la plataforma y solicita el código de inmediato;
Netflix usa la solicitud normal de inicio, no el código temporal. La lista de
plataformas se lee del catálogo activo de Streaming Box para incluir las nuevas
plataformas configuradas. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.128
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Exclusión de suscripciones de recordatorios — 1.10.127

Las suscripciones 8420, 8491, 8439, 8486, 8376, 8386 y 8427 no generan ni envían recordatorios. Las filas pendientes o en revisión se marcan como omitidas al procesar el worker; el historial de compra se conserva. Sin migración; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.127
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Renovación con coincidencia exacta — 1.10.126

Al renovar una cuenta, el CRM prioriza la plataforma con el mismo nombre del producto comprado; así Netflix no coincide con variantes como Netflix Miembro Extra. Los nombres exactos duplicados siguen requiriendo selección manual. Sin migración; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.126
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Entrega de renovaciones confirmadas — 1.10.125

El flujo exige `ok: true` en la respuesta de Streaming Box antes de enviar al
chat el mensaje de entrega devuelto por esa API. El registro de ventas y
recordatorios del CRM se intenta después; si falla, la entrega sigue y el
registro se puede reintentar sin volver a enviar el mensaje. No requiere
migración ni cambios al agente; recrear solo `app`.

### Renovaciones desde el perfil del cliente — 1.10.124

En cada cuenta del perfil, **Renovar** abre el flujo de venta con la plataforma y
duración anteriores preseleccionadas cuando hay una única coincidencia activa.
El CRM consulta precio y stock actuales; la operación confirmada genera una
orden nueva y registra el seguimiento en el chat abierto. No extiende ni altera
la suscripción previa. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.124
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Resultados, origen de Marketplace y entrada directa a la Bandeja — 1.10.123

Los reportes usan un offset numérico cuando MariaDB no tiene instaladas las
tablas de zona horaria; esto evita que las ventas confirmadas desaparezcan de
los resultados. El primer mensaje con enlace a un artículo de Facebook
Marketplace se registra como origen publicitario y se agrupa en una sola fila.
La guía de inicio se quitó del menú y `/` vuelve directamente a la Bandeja.
Sin migración; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.123
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Desplazamiento del historial de Aprendizaje — 1.10.122

La página de **Aprendizaje** ocupa la altura del panel y permite desplazar hasta las fechas más antiguas del historial. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.122
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Pendientes por tiempo de espera — 1.10.121

Dentro de cada prioridad, **Pendientes de atención** muestra primero los chats que llevan más tiempo esperando respuesta. Incluye el ajuste responsive de **Aprendizaje** de 1.10.120. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.121
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Responsive de Aprendizaje — 1.10.120

Las propuestas, reglas aprobadas y el historial de **Aprendizaje** se ajustan a móviles; los textos extensos se parten y los botones caben en la pantalla. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.120
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Pendientes de atención en orden descendente — 1.10.119

Cada grupo de **Pendientes de atención** ordena los chats por la fecha de su último mensaje entrante, del más reciente al más antiguo. Se mantiene la prioridad de códigos y soportes. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.119
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Perfil del cliente en la Bandeja — 1.10.118

El panel del cliente muestra ventas/cuentas, citas y recordatorios activos en secciones desplegables. Propietarios y administradores pueden desactivar recordatorios pendientes o en revisión; los que ya están enviándose quedan protegidos. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.118
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Nombre del producto en recordatorios de equivalencias — 1.10.117

Los recordatorios usan el producto comprado y los días del plan cobrado; una cuenta equivalente entregada por falta de stock no cambia el texto ni la fecha. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.117
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Limpieza de dependencias — 1.10.116

Se retiró `@dnd-kit/sortable`, que no tenía referencias en código; `@dnd-kit/core` sigue instalado para el kanban. Chromium queda en la imagen final para evitar descargarlo en cada arranque. No hay migración ni cambios de comportamiento; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.116
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Medición de recordatorios y texto renovado — 1.10.115

En **Resultados** se ven los avisos enviados, las respuestas recibidas dentro de 7 días y las nuevas órdenes de la misma plataforma/chat dentro de 30 días, con tasas y gráficas por plataforma. Las tasas solo usan avisos cuyo plazo ya terminó; los recientes quedan en seguimiento. El recordatorio usa el nombre de la plataforma realmente entregada, también cuando se aplica una equivalencia por falta de stock, y tiene un saludo más cálido. Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/releases/strbx-crm-v1.10.115
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml config --quiet
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml build --build-arg SOURCE_COMMIT=COMMIT_DEL_RELEASE app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml up -d app
docker compose --env-file .env -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml -f deploy/vps/crm/docker-compose.agent.yml ps app
```

### Personalización y exportación de conversaciones — 1.10.114

Recrear solo `app`. En el menú **Más acciones** de cada chat, la Bandeja permite elegir uno de seis temas y subir un fondo JPG, PNG o WEBP de hasta 5 MB. La preferencia queda en el navegador donde se eligió. **Exportar conversación (.txt)** descarga todo el historial disponible; identifica adjuntos por tipo y nombre, pero no incluye los binarios. Sin migración ni cambios al agente.

### Código temporal de Netflix desde la guía existente — 1.10.113

Recrear solo `app`. Al enviar desde el CRM el mensaje completo con los pasos
Netflix que usa el negocio, la autorización se registra sin enviar otra guía.
Si el cliente responde **CÓDIGO** dentro de 30 minutos, se solicita la acción
Netflix **Temporal** en Streaming Box. Una guía autoriza una sola consulta y se
mantiene el límite automático de 30 días por pedido. Sin migración ni cambios
al agente.

### Seguimiento de códigos, renovaciones y notificaciones — 1.10.112

Actualizar `app` y `agent` con la configuración de Compose de la VPS. Desplegar el CRM primero para que pueda registrar el nuevo motivo de inventario del agente. La autorización de Netflix se ofrece en **Códigos → Netflix** para chats individuales de WhatsApp Web con una única suscripción vigente. Usa la conexión de automatización de códigos ya configurada. Sin migración.
El botón de notificaciones de la bandeja activa o silencia el sonido y conserva la preferencia en el navegador.

### Fecha del mensaje en pendientes — 1.10.111

La fecha y el tiempo de espera de cada fila corresponden al último mensaje
mostrado. La cola conserva el orden por el pendiente sin respuesta más antiguo.
Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build app
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Navegación entre imágenes — 1.10.110

La vista ampliada permite cambiar entre las imágenes disponibles del chat con
las flechas laterales o las teclas izquierda/derecha. Muestra el número de
imagen actual y desactiva la navegación al llegar al primer o último elemento.
Sin migración ni cambios al agente; recrear solo `app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build app
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Menú de acciones de mensajes — 1.10.109

Al pasar el cursor o enfocar un mensaje, aparecen los tres puntos. Al pulsarlos
se abre directamente el menú con responder, más reacciones y las acciones que
apliquen al mensaje, sin mostrar primero los emojis rápidos. En pantallas
táctiles, el botón queda visible para poder tocarlo. Sin migración ni cambios al
agente; recrear solo `app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build app
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
```

### Solicitud automática de códigos Netflix — 1.10.108

Cuando el cliente escribe **CÓDIGO** después de recibir la instrucción en ese
chat, el agente pide al CRM consultar la única suscripción Netflix vigente. El
CRM envía el código por la misma conversación y línea. El bot solo solicita un
código por pedido durante 30 días, también si el pedido se consulta desde otro
chat. Las solicitudes manuales desde **Códigos** no usan este límite. Los fallos
quedan para atención humana sin avisos al cliente ni reintentos automáticos.
Requiere las migraciones `0024_automatizacion_codigos_netflix` y
`0025_codigo_netflix_una_vez_por_pedido`, que se aplican al iniciar la app;
recrear `app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build app
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app
docker compose --env-file .env -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml ps app agent
```

Después del despliegue, en **Códigos** guarda la cuenta administradora de
Streaming Box y activa la automatización. La contraseña se cifra en MariaDB;
cada consulta abre y cierra una sesión temporal. El menú de acciones de mensajes
se abre desde los tres puntos al pasar el cursor, sin interceptar clic derecho,
selección ni copia.

### Acciones rápidas en mensajes — 1.10.105

La bandeja muestra reacciones rápidas y un menú al pasar el cursor o enfocar un
mensaje de WhatsApp; en pantalla táctil, tocar el mensaje abre la barra. Se
puede responder, abrir más reacciones, descargar medios y editar/eliminar según
las reglas de WhatsApp. El filtro de no leídos ahora se llama **Pendientes por
leer**. Sin migración ni cambios al agente; recrea solo `app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml up -d --build app
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml ps app
```

### Claridad en pendientes y recordatorios — 1.10.104

Pendientes distingue chats sin leer de chats leídos que todavía requieren
atención y señala cuándo llegó un mensaje nuevo después de marcarlos. Las
tarjetas del resumen mensual por plataforma filtran la lista del día. No hay
migración ni cambios al agente; recrea solo `app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml up -d --build app
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml ps app
```

### Recuperación disponible tras recargar — 1.10.103

El ingreso manual del código Disney permanece visible aunque se recargue el
panel o se cierre el aviso del timeout. Pegarlo y enviarlo no realiza otra
solicitud al proveedor. Sin migración; recrea solo `app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml up -d --build app
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml ps app
```

### Recuperar códigos Disney tras timeout — 1.10.102

Si la búsqueda externa del correo vence, el panel Códigos permite pegar el OTP
recibido y enviarlo al chat con confirmación explícita. No hace una segunda
solicitud a Disney. La corrección del tiempo de búsqueda del proveedor requiere
cambios en su API, que es externa a este despliegue. Sin migración; recrea solo
`app`:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml up -d --build app
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml ps app
```

### Reglas comerciales y reanudación de turnos — CRM 1.10.98 / agente 2.0.2-strbx-commercial.16

Esta revisión deja en silencio y escala las solicitudes de Disney Estándar o
sin ESPN, reconoce «disnet», distingue «Disney o Netflix» de un combo y acepta
«me la regalas» solo después de una cotización vigente. También permite que un
combo para una sola pantalla sume ambas tarifas y que «Devolver control a la
IA» reprocese mensajes pendientes ya vistos sin duplicarlos. Se requiere
migrar y recrear `app` y `agent` con los tres archivos Compose:

```bash
cd /opt/strbx/sites/crm
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml build app agent
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml up -d app agent
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml \
  -f deploy/vps/crm/docker-compose.agent.yml ps app agent
```

### Inventario para respuestas automáticas — 1.10.96

El incidente del 11 de noviembre dejó todas las plataformas con su confirmación
manual apagada. Se verificaron las existencias reales antes de recuperar sus
cotizaciones. La fuente automática elimina esa dependencia operativa.

En esta VPS, `scripts/sync-commercial-stock.py` consulta el lector de inventario
del contenedor `pagev3-migration-api-1`, usando su lógica de ventas sin modificar
el backend ni copiar cookies. Los IDs/nombres de producto están verificados en
el script. Una identidad cambiada se omite y una plataforma inactiva tiene cero
stock; las demás siguen verificándose. Si falla el lector, el CRM descarta el
snapshot a los 150 segundos. No se infieren equivalencias por
similitud de nombre. No se modifica inventario ni se envía WhatsApp.

Configura `CRM_STOCK_ORGANIZATION=<ID org_ del CRM>` en
`/opt/strbx/shared/crm-stock-sync.env` (modo 0600) e instala las unidades:

```bash
install -m 0644 deploy/vps/crm/strbx-crm-stock-sync.service /etc/systemd/system/
install -m 0644 deploy/vps/crm/strbx-crm-stock-sync.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start strbx-crm-stock-sync.service
systemctl enable --now strbx-crm-stock-sync.timer
systemctl status strbx-crm-stock-sync.timer
```

El snapshot atómico vive en `/srv/strbx/data/crm/app/commercial-stock.json`, sin
secretos. Agrega `COMMERCIAL_STOCK_PATH=/data/commercial-stock.json` al `.env`
y recrea solo `app`. Un servicio fallido o una lectura caducada no reutilizan
confirmaciones manuales. Retirar esta variable vuelve al modo manual.
Verifica `journalctl -u strbx-crm-stock-sync.service`, dos ejecuciones consecutivas
del timer y las cantidades de Ajustes → Plataformas y precios.

### Citas de mensajes guardados tras revincular WhatsApp — 1.10.95

La app ahora acepta mensajes citados que se guardaron antes de volver a vincular
una sesión QR. Antes de enviar, comprueba el chat real al que pertenece el ID;
no permite citar mensajes de otra conversación. Recrea únicamente `app`; no
requiere migración ni reiniciar el agente.

### Stock confirmado para el agente — 1.10.92

Construye y recrea `app` y `agent` con los tres archivos Compose. Se aplica al
arrancar la migración MariaDB `0022_normal_cobalt_man`. En Ajustes → Plataformas
y precios, revisa el inventario de Streaming Box y marca **Stock confirmado**
solo para plataformas disponibles; desmárcalo al agotarse. Sin confirmación, el
agente no cotiza esa plataforma y escala la conversación. La API de inventario
requiere la sesión autenticada del navegador; el agente servidor no la posee,
por eso la confirmación es manual y no debe presentarse como sincronización en
tiempo real. La versión del agente es `2.0.2-strbx-commercial.13`.

### Intención comercial y aprendizaje 1.10.91

Construir y recrear `app` y `agent` con los tres archivos Compose (principal,
VPS y `deploy/vps/crm/docker-compose.agent.yml`). No requiere migración.
El agente publica versión `2.0.2-strbx-commercial.12`. Catálogo y cantidades
usan únicamente las tarifas ya configuradas; no se importan precios históricos.
Las nuevas ramas conservan pausas y exclusiones; el aprendizaje no aprueba
propuestas existentes ni reanaliza el histórico. La comprobación del flujo usa
CRM y almacenamiento simulados, sin llamar a IA ni enviar a clientes.

### Bloquear y desbloquear chats 1.10.90

WhatsApp Web retiró `getContactToBlockOnlyUseIfNoAssociatedChat`, que seguía
usando `whatsapp-web.js` 1.34.7. Sus nuevos handlers son callbacks de UI y
abren un diálogo; el CRM usa la acción directa sobre el contacto del chat y
mantiene el resolver anterior cuando está disponible. No requiere migración;
despliega recreando solo `app`.

### Conversaciones ocultas 1.10.88

En Bandeja, el menú contextual permite ocultar o devolver una conversación a la
lista. El estado `hidden_at` se comparte con todos los usuarios de la
organización; ocultar no bloquea en WhatsApp ni elimina el hilo. **Ocultos**
permite encontrarlo y restaurarlo. Las conversaciones ocultas no aparecen en la
Bandeja normal, en búsqueda de mensajes ni en Pendientes.

### Atención comercial 1.10.87

Construir y recrear `app` y `agent`; el arranque aplica la migración aditiva
`0020_mejoras_atencion` (bitácora, versión de control y origen de sistema).
La migración 0019 ya existente conserva su SQL; se completa su snapshot para
que Drizzle no vuelva a crear el catálogo de tarifas.

`WHATSAPP_WEB_SYSTEM_SENDERS` contiene solo identidades exactas auditadas de
avisos internos de WhatsApp. Se comprueba el origen, no el cuerpo de un mensaje
real. La configuración aprobada del 9 de noviembre se aplica una sola vez con
el script de esa fecha: Spotify a 10.000 COP/30 días y plantillas de confianza
y revisión de disponibilidad. El script es idempotente y por defecto solo
previsualiza; `--apply` limita los cambios a la organización del propietario.

En Bandeja → Pendientes, **Con aviso de ausencia** filtra los casos que lo
recibieron en el episodio pendiente. **Retomar con IA** reenvía solo la ráfaga
pendiente del chat seleccionado, si el negocio está disponible y se cumplen las
exclusiones. No se reproduce la cola al volver a Disponible. Los detalles del
chat muestran estado actual y actividad futura del control; no inventan una
bitácora de días anteriores. Una intervención humana invalida turnos anteriores.

El panel Códigos consulta las suscripciones registradas de esa conversación.
Cuando hay varias, se confirma el ID; consulta y entrega se coordinan entre
pestañas con Web Locks, con bloqueo local como alternativa del navegador.

### Tarifas comerciales y combos (1.10.79)

Configura las tarifas de venta en **Ajustes → Plataformas y precios**. La tarifa
COP y duración se resuelven en las respuestas rápidas y los combos del agente.
La importación desde respuestas rápidas solo toma un precio y duración únicos;
puede hacerse desde la pantalla o mediante `scripts/import-platform-prices.ts
--apply` bundleado con esbuild y ejecutado dentro de `app`. No pisa tarifas
existentes ni modifica precios/saldos de la API de ventas. Las condiciones de
garantía se conservan únicamente donde ya estaban aprobadas en la plantilla.

Esta versión requiere construir y recrear `app` y `agent` con el complemento
`docker-compose.agent.yml`; `agent-db` y sus datos se conservan. La prueba de
construcción del agente verifica que cada turno relea precios y que un fallo
del CRM no reutilice tarifas antiguas. No hace llamadas al LLM ni envíos reales.

Para una base MySQL externa que ofrezca certificados de una CA pública, agrega
`ssl-mode=VERIFY_IDENTITY` a los parámetros de `DATABASE_URL` (con `?` si no
hay parámetros, o `&` si ya existen). Runtime, migraciones, doctor y Drizzle
verifican certificado y nombre del servidor. No se admite desactivar esa
verificación como alternativa. Prueba el certificado antes de recrear la app;
una base local sin TLS conserva su configuración sin ese parámetro.

```bash
cd /opt/strbx/sites/crm
git pull --ff-only
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml up -d --build app
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml ps
```

Los logs de la aplicación:

```bash
docker compose --env-file .env \
  -f docker-compose.yml \
  -f deploy/vps/crm/docker-compose.server.yml logs --tail 100 app
```

Los logs del proxy:

```bash
cd /opt/strbx/proxy
docker compose -f compose.yml logs --tail 100 caddy
```

## Migrar desde la base PostgreSQL anterior

El migrador copia filas directamente a MariaDB; no exporta dumps. Debe
ejecutarse con `DATABASE_URL` apuntando al destino MariaDB y
`LEGACY_DATABASE_URL` apuntando al origen PostgreSQL:

```bash
pnpm db:migrate
pnpm db:migrate:postgres-to-mariadb
```

El script conserva IDs, valida compatibilidad y conteos, y se niega a
sobrescribir tablas destino que ya tengan datos. Mantén las credenciales del
origen fuera del archivo versionado y retira la variable temporal al terminar.

## Agregar otro sitio

1. Clona su código en `/opt/strbx/sites/<sitio>` y crea su persistencia en
   `/srv/strbx/data/<sitio>`.
2. En su Compose, evita `ports:`; conecta el servicio a `strbx_proxy` con
   un alias único.
3. Añade el dominio al Caddyfile con
   `reverse_proxy <alias>:<puerto-interno>`.
4. Apunta el DNS a esta VPS y recarga Caddy:

```bash
cd /opt/strbx/proxy
docker compose -f compose.yml exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Así cada sitio puede desplegarse por separado y compartir HTTPS sin compartir
su configuración ni sus datos persistentes.

## Migración de líneas WhatsApp a Rust

La guía para verificar la recuperación histórica y retirar los perfiles
Chromium una vez terminada está en
[`docs/MIGRACION-WHATSAPP-RUST.md`](../../docs/MIGRACION-WHATSAPP-RUST.md).
No elimines los perfiles mientras haya chats pendientes. Al limpiar, conserva
la base del CRM, los adjuntos disponibles y el volumen cifrado de las sesiones
Rust. Evita `docker system prune` y otras limpiezas globales.
