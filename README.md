# Strbx CRM

[![CI](https://github.com/StreamingBox/CrmStrbx/actions/workflows/ci.yml/badge.svg)](https://github.com/StreamingBox/CrmStrbx/actions/workflows/ci.yml)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)

CRM autogestionado para atender conversaciones de WhatsApp, organizar clientes y
dar seguimiento comercial desde una sola bandeja. Este repositorio contiene la
versión adaptada para **Strbx** y se despliega desde
[StreamingBox/CrmStrbx](https://github.com/StreamingBox/CrmStrbx).

## Qué incluye

- Bandeja en tiempo real, contactos, conversaciones, pipeline y resultados.
- Varias sesiones de WhatsApp Web vinculadas por QR; cada conversación responde
  usando la sesión que la recibió.
- Mensajes y archivos multimedia entrantes y salientes.
- Modo Cloud API de Meta como transporte alternativo.
- Equipo, permisos, ajustes de marca y conexión opcional a un agente externo.
- [Guía para integrar un agente externo](docs/integrar-agente.md) (opcional).
- API de salud en `/api/health` y contrato del agente en
  [docs/openapi.json](docs/openapi.json).

El transporte QR usa WhatsApp Web, no la API oficial de Meta. Es experimental:
WhatsApp puede cerrar o limitar sesiones; conviene probarlo con números de
prueba y mantener acceso al teléfono que escaneó cada QR.

## Datos y persistencia

- Los registros relacionales del CRM se guardan en **MariaDB/MySQL** mediante
  Drizzle. La conexión se configura en `DATABASE_URL`.
- En la VPS, el perfil de WhatsApp Web y los archivos multimedia viven en el
  volumen persistente `/srv/strbx/data/crm/app` (montado como `/data`). No
  son filas de MariaDB. Para multimedia también existe el adaptador opcional
  de almacenamiento S3-compatible.
- No guardar `.env`, contraseñas, tokens ni llaves en GitHub. El ejemplo
  versionado es [.env.example](.env.example); el archivo real debe tener
  permisos restringidos.

## Desarrollo local

Requisitos: Node.js 20 o superior, pnpm 11 y Docker.

```bash
pnpm install
docker compose -f docker-compose.dev.yml up -d mariadb
pnpm init-env --domain localhost
```

Edita el `.env` local y configura:

```dotenv
APP_BASE_URL=http://localhost:3000
DATABASE_URL=mysql://strbx_dev:strbx-dev@127.0.0.1:3307/strbx_crm_dev
WHATSAPP_TRANSPORT=web
```

Después inicia el esquema y la aplicación:

```bash
pnpm doctor
pnpm db:migrate
pnpm dev
```

Comprobaciones antes de integrar cambios:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Despliegue en la VPS

El diseño de producción separa cada sitio y mantiene un único proxy Caddy:

| Recurso | Ruta |
|---|---|
| Código y Compose del CRM | `/opt/strbx/sites/crm` |
| Caddy compartido | `/opt/strbx/proxy` |
| Sesiones QR y archivos persistentes | `/srv/strbx/data/crm/app` |
| Base relacional | MariaDB externa configurada en `DATABASE_URL` |

La base externa debe permitir conexiones desde la IP pública de la VPS y desde
la base de datos seleccionada. No habilites acceso desde cualquier IP. El
proxy compartido es el único que publica los puertos 80/443; el contenedor del
CRM no publica puertos al host.

El procedimiento de instalación, actualización, salud y alta de otro sitio
está en [deploy/vps/README.md](deploy/vps/README.md). El Compose específico
del CRM está en
[deploy/vps/crm/docker-compose.server.yml](deploy/vps/crm/docker-compose.server.yml),
y el proxy está en [deploy/vps/proxy](deploy/vps/proxy/).

## Migración de datos heredados

El esquema actual está en `drizzle/mysql/`. Para copiar registros desde una
instalación PostgreSQL existente:

1. Aplica el esquema MariaDB con `pnpm db:migrate`.
2. Define temporalmente `DATABASE_URL` (destino MariaDB) y
   `LEGACY_DATABASE_URL` (origen PostgreSQL).
3. Ejecuta `pnpm db:migrate:postgres-to-mariadb`.

El migrador conserva IDs, verifica tablas y columnas, compara conteos y se
detiene si las tablas de destino ya contienen datos. No crea dumps ni incluye
credenciales en el repositorio.

## Organización del código

- `src/app/`: pantallas y rutas API de Next.js.
- `src/server/`: lógica de conversaciones, WhatsApp, contactos y negocio.
- `src/lib/db/`: esquema y acceso a MariaDB.
- `drizzle/mysql/`: migraciones SQL versionadas.
- `scripts/`: migraciones, diagnóstico y pruebas de integración.
- `deploy/vps/`: Compose para el CRM y proxy multi-sitio.
- `tests/`: pruebas unitarias y guiones de aceptación.

La guía técnica para trabajar en el repositorio está en [AGENTS.md](AGENTS.md).
El registro de cambios está en [CHANGELOG.md](CHANGELOG.md).

## Licencia

[MIT](LICENSE).
