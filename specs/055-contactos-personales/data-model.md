# Modelo de datos — exclusión de contactos personales

## `contact.exclude_from_google_sync`

- Booleano no nulo, default `false`; true identifica una persona que no debe
  copiarse a Google ni recibir consecutivo comercial.
- La marca vive en la ficha y no en la fila de `google_contacts_sync`, porque
  desconectar Google borra los estados de sincronización.
- No duplica teléfono, nombre ni identidad. Se usa la relación existente de
  contacto y organización.

## Estado Google por contacto

- Al excluir, se conserva la fila de `google_contacts_sync` como `skipped` con
  motivo `Excluido manualmente (personal)` y se conserva su `resourceName` para
  no perder el vínculo ya existente.
- Al volver a incluir, la fila vuelve a `pending`; el worker actualiza el mapeo
  y asigna consecutivo solo tras confirmación de Google.
