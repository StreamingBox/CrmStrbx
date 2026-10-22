# Strbx VPS multi-sitio

## Carpetas en el servidor

- `/opt/strbx/sites/<sitio>`: código, Compose y configuración propia del sitio.
- `/opt/strbx/proxy`: Caddy compartido; es el único servicio que publica 80/443.
- `/srv/strbx/data/<sitio>`: datos persistentes separados por aplicación.
- `/srv/strbx/data/proxy/caddy`: certificados y estado de Caddy.

Cada sitio mantiene su propia base de datos y su red interna. Solo la app que
necesita tráfico web se conecta también a la red Docker externa `strbx_proxy`,
con un alias único (por ejemplo, `crm`). No se publican los puertos de las apps.

## CRM

El `docker-compose.server.yml` conserva el Compose de instalación y monta los
archivos de sesión de WhatsApp y multimedia en `/srv/strbx/data/crm`. Los datos
relacionales del CRM se guardan en la MariaDB externa indicada en `DATABASE_URL`;
el Compose nuevo no inicia PostgreSQL local. La base PostgreSQL anterior se
mantiene separada como origen de migración hasta verificar el cambio. El Caddy
incluido en el Compose original queda detrás del perfil `standalone`; en la VPS
se utiliza el proxy compartido.

Para una migración inicial desde PostgreSQL, primero aplica el esquema MariaDB
con `pnpm db:migrate`, luego define `LEGACY_DATABASE_URL` de forma temporal y
ejecuta `pnpm db:migrate:postgres-to-mariadb`. El migrador no crea dumps: copia
filas directamente, conserva IDs, valida tablas/columnas y compara los conteos.
Se niega a sobrescribir tablas destino que ya tengan datos.

Desde `/opt/strbx/sites/crm`:

```bash
chmod 600 .env
docker compose -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml --env-file .env config --quiet
docker compose -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml --env-file .env up -d --build app
```

Comandos habituales:

```bash
cd /opt/strbx/sites/crm
docker compose -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml --env-file .env ps
docker compose -f docker-compose.yml -f deploy/vps/crm/docker-compose.server.yml --env-file .env logs -f app
cd /opt/strbx/proxy
docker compose -f compose.yml logs -f caddy
```

## Agregar otro sitio

1. Crear `/opt/strbx/sites/<sitio>` y `/srv/strbx/data/<sitio>`.
2. En su Compose, no publicar `ports`; conectar la app a la red externa
   `strbx_proxy` y asignarle alias único `<sitio>`.
3. Añadir al Caddyfile un bloque para el dominio, usando
   `reverse_proxy <sitio>:<puerto-interno>`.
4. Apuntar el DNS del dominio a la IP de esta VPS y recargar Caddy.

Para recargar Caddy después de editar el archivo:

```bash
cd /opt/strbx/proxy
docker compose -f compose.yml exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Así cada stack puede actualizarse o reiniciarse por separado, mientras que
Caddy gestiona HTTPS y enruta cada dominio a su sitio.
