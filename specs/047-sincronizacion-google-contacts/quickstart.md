# Guía de puesta en marcha — Google Contacts

## Antes de Cloud Console

1. Publicar la versión del CRM que contiene el conector y aplicar automáticamente su migración de MariaDB.
2. En el `.env` de la VPS activar `GOOGLE_CONTACTS_SYNC=on`, conservar el `APP_BASE_URL=https://crm.strbx.com.co` y reiniciar el contenedor.
3. En Contactos, abrir **Google Contacts** y copiar el URI de retorno mostrado. Debe ser exactamente `https://crm.strbx.com.co/api/google-contacts/callback` si ese es el `APP_BASE_URL` publicado.

## Google Cloud

1. Seleccionar el proyecto donde se habilitó People API.
2. En **Google Auth Platform → Branding**, dejar app name `Strbx CRM`, correo de soporte/desarrollador vigente, home `https://crm.strbx.com.co`; completar política/terms con páginas reales antes de solicitar verificación de producción. Autorizar `strbx.com.co` en dominios y verificar propiedad en Search Console si Google lo solicita.
3. En **Data Access**, declarar el scope `https://www.googleapis.com/auth/contacts` además de identidad básica que usa OAuth (`openid`, `email`).
4. En **Clients → Create client → Web application**, agregar como Authorized redirect URI el valor copiado del CRM. Crear y copiar Client ID y Client secret una sola vez.
5. Para producción, elegir **Publish app**. Para uso exclusivo del dueño puede aplicar la excepción de uso personal de Google; si se va a ofrecer a otros usuarios, preparar y enviar la verificación OAuth y de scope sensible. La app no quita por sí sola la pantalla de advertencia mientras siga sin verificar.
6. En el CRM pegar Client ID y Client secret, pulsar **Conectar Google**, escoger la cuenta que guarda los contactos y aceptar el permiso.
7. Pulsar **Sincronizar ahora**. Confirmar estado y totales en la tarjeta. Después, el worker revisa altas/cambios del CRM cada 15 segundos mientras el servidor esté activo.

## Dedupe y límites

- El primer backfill busca teléfonos exactos normalizados. Un único resultado se actualiza y mapea; cero crea; más de uno se omite para revisión.
- Un número duplicado dentro del CRM también se omite; los grupos y personas sin teléfono válido no se envían.
- La sincronización es CRM→Google; no borra filas existentes en Google y no copia cambios de Google al CRM.
- El refresh token se guarda cifrado en la base del CRM. Para quitar acceso, usar **Desconectar** en el CRM y, si se desea, revocar Strbx CRM también desde la seguridad de la cuenta Google.
