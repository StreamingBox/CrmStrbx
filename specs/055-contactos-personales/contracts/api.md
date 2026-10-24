# Contrato interno — exclusión de contactos personales

## `PATCH /api/contacts/{id}`

Entrada opcional: `{ "excludeFromGoogleSync": boolean }`.

- Requiere sesión autenticada, organización propia y rol owner/admin para cambiar
  la exclusión. Con la bandera `GOOGLE_CONTACTS_SYNC` desactivada, este campo
  devuelve 404 `feature_disabled`.
- La respuesta incluye `contact.excludeFromGoogleSync`.
- La respuesta incluye `googleNameRestoration` (`not_needed`, `restored` o
  `failed`); un fallo nunca reactiva la sincronización.
- Al cambiar a false, el estado queda pendiente para la siguiente reconciliación.
