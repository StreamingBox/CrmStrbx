# Cambios de Strbx CRM

## 1.6.0 — Adaptación para StreamingBox

- Repositorio, insignias y documentación dirigidos a
  [StreamingBox/CrmStrbx](https://github.com/StreamingBox/CrmStrbx).
- MariaDB/MySQL como base relacional, esquema Drizzle y migrador para importar
  registros existentes desde PostgreSQL.
- Conexión de varias sesiones de WhatsApp Web por QR, con su propia sesión
  persistente y respuestas por la misma cuenta que recibió la conversación.
- Persistencia de la VPS organizada bajo /opt/strbx y /srv/strbx, con Caddy
  compartido para alojar varios sitios.
- Instrucciones propias de desarrollo, despliegue y operación; se retiraron
  guías, imágenes y configuración local que no forman parte de Strbx CRM.

## Verificación

El workflow de GitHub Actions ejecuta typecheck, lint, pruebas, build y
construcción de la imagen. Los tags vX.Y.Z publican la imagen en
ghcr.io/streamingbox/crmstrbx.

Para actualizar una VPS, sigue [deploy/vps/README.md](deploy/vps/README.md).
