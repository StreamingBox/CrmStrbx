# 047 — Sincronización automática con Google Contacts

**Carril:** ciclo completo. Crea persistencia para credenciales OAuth, estados de autorización y correspondencia CRM↔Google.

## Problema

La exportación CSV obliga a importar manualmente y los contactos diarios pueden duplicarse. El dueño quiere que el CRM mantenga sus contactos en Google Contacts sin volver a cargar archivos.

## Historias y criterios de aceptación

### US1 — Conectar una cuenta Google (P1)

- Un dueño o administrador activa el conector desde Contactos y autoriza su cuenta Google con OAuth de servidor.
- El CRM muestra la cuenta vinculada y el estado de conexión; cancelar o rechazar permisos no borra una conexión previa.
- El URI de retorno se deriva de `APP_BASE_URL` y es visible para copiar en Google Cloud.
- El conector está apagado por defecto con `GOOGLE_CONTACTS_SYNC`; apagado, rutas 404, UI oculta y no hay tráfico a Google.

### US2 — Migrar y mantener contactos sin duplicarlos (P1)

- «Sincronizar ahora» hace un backfill de contactos persona de la organización autenticada y el worker mantiene al día cambios y altas en un máximo objetivo de 2 minutos mientras la instancia está disponible.
- La sincronización es unidireccional CRM→Google; compara teléfono internacional normalizado y la correspondencia persistida antes de crear. Reutiliza el contacto Google con un único teléfono coincidente.
- Si un teléfono coincide con varios contactos Google o CRM, no crea ni fusiona: lo marca para revisión. Sin teléfono válido, se omite con motivo.
- Excluye grupos de WhatsApp. No elimina contactos Google ni pisa campos ajenos al CRM (p. ej. correo, foto, dirección); mantiene el rótulo visible del CRM (`bandera Cliente #000001`), el nombre original, teléfono, número CRM, canal y notas.
- Cambios repetidos no generan escrituras duplicadas; errores quedan visibles y se reintentan con espera creciente.

### US3 — Administrar la conexión y revisar el resultado (P2)

- La pantalla informa pendientes, sincronizados, omitidos, errores y última sincronización; un backfill repetido no vuelve a escribir contactos sin cambios.
- Desconectar elimina los tokens guardados localmente y detiene el worker; no borra los contactos ya creados en Google.
- Una caída/revocación de Google no bloquea el CRM ni pierde contactos: la operación local continúa y la sincronización se reintenta o pide reconectar.

## Seguridad y límites

- Solo owner/admin configura, conecta, sincroniza manualmente o desconecta.
- Scope mínimo para la operación: `https://www.googleapis.com/auth/contacts` (necesario para leer y escribir contactos y deduplicar); se solicita también `openid email` para identificar la cuenta vinculada.
- Client secret y refresh token cifrados con AES-256-GCM; nunca regresan a navegador ni logs. Todas las filas y consultas llevan `organization_id`.
- No se importan cambios Google→CRM, grupos, listas de marketing ni se envían mensajes.
- Sin la bandera o sin consentimiento, la app sigue funcionando como CRM normal.

## Decisiones abiertas/operativas

- Google puede mostrar advertencia de app no verificada para el scope sensible. El dueño decidirá en Google Cloud si publica para uso personal limitado o inicia la verificación completa; el CRM no publica ni verifica la app por su cuenta.
- El intervalo de worker es eventual, no tiempo real; el botón manual permite iniciar y observar el backfill.
