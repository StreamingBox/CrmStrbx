# 044 — Exportar contactos a Google Contacts

**Carril:** ligero. No cambia el modelo de datos ni un contrato externo; agrega
una descarga autenticada desde Contactos.

## Problema

El usuario quiere conservar sus contactos directamente en Contactos de Google,
pero el CRM no ofrece un archivo preparado con los encabezados que Google
reconoce.

## Criterios de aceptación

1. Desde Contactos se puede descargar un CSV importable en Contactos de Google.
2. La exportación incluye todas las personas de la organización, no el límite
   de 200 que usa la pantalla, y nunca mezcla grupos de WhatsApp con personas.
3. Por defecto exporta contactos activos; si «Ver archivados» está activado,
   incluye también los archivados.
4. Exporta como nombre visible el mismo rótulo del CRM: bandera del país si se
   puede determinar y `Cliente #000001` con el consecutivo correspondiente.
   Para identidades con `@`, no inventa una bandera. Incluye también teléfono
   internacional, notas, canal y número del CRM con encabezados de Google.
5. Solo la organización autenticada puede descargar sus datos.

## Decisiones y límites

- El archivo es CSV UTF-8 con BOM, comillas RFC 4180 y fila de encabezados.
- «First Name» y «File as» contienen el rótulo visible del CRM para que Google
  muestre el consecutivo al importar. El nombre original se conserva en un
  campo personalizado «Nombre original».
- Google Contacts limita/recomienda lotes de hasta 3.000 contactos. La
  exportación no descarta filas; el usuario deberá dividir archivos mayores
  antes de importarlos.
- No se crea integración ni sincronización automática con Google. La carga la
  inicia el usuario desde Contactos de Google.

## Referencia de formato

[Ayuda oficial de Google: importar contactos a Contactos de Google](https://support.google.com/contacts/answer/15147365?hl=es)
