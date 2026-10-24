# 055 — Excluir contactos personales de Google Contacts

**Carril:** ciclo completo — cambia el dato del contacto, la sincronización y la
numeración visible.

## Problema

El CRM reemplaza en Google Contacts el nombre visible por el consecutivo de
cliente o revendedor. Algunos contactos personales no deben entrar en la
sincronización ni consumir un consecutivo.

## Comportamiento observable

- Un propietario o administrador puede marcar/desmarcar un contacto como
  personal desde **Contactos → Editar**.
- Marcado como personal: no se crea ni actualiza en Google Contacts, no aparece
  en el CSV de Google y no tiene número de cliente ni de revendedor.
- Los consecutivos de los demás contactos sincronizados quedan contiguos; los
  números liberados vuelven al conjunto disponible.
- Si el contacto ya se había sincronizado, el CRM restaura su nombre visible al
  nombre original conservado en la ficha y quita los campos que el CRM agregó.
  Conserva el contacto Google y los campos ajenos al CRM; no lo elimina.
- La exclusión persiste al desconectar y volver a conectar Google. Al quitar la
  marca, el contacto vuelve a ser elegible para sincronización y recibe número
  solo después de que Google confirme la operación.
- El contacto y su historial de conversación siguen visibles en el CRM. Esta
  marca excluye solo la sincronización comercial y sus consecutivos.

## Seguridad y límites

- Solo propietario/administrador puede cambiar la marca.
- Toda consulta y actualización sigue acotada por `organization_id`.
- No se borra el contacto de Google ni sus datos. La restauración edita solo
  campos administrados por el CRM (nombre visible, campos `Strbx CRM · ` y
  notas agregadas por el CRM); conserva teléfonos y otros campos.
- Un fallo temporal al restaurar el nombre no reactiva la sincronización. La UI
  informa que la exclusión quedó aplicada y que Google no pudo restaurarse.
