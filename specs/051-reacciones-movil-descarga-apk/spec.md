# 051 — Reacciones móviles y descarga del APK

Carril ligero. No cambia el modelo de datos ni los contratos de WhatsApp.

## Comportamiento observable

- En pantallas táctiles, los mensajes no muestran botones de reacción encima de
  sus burbujas de forma permanente.
- Al tocar una burbuja válida, aparece junto a ella el control para reaccionar;
  al tocarlo se abre el selector existente. En escritorio se conserva el
  control al pasar el cursor o enfocar con teclado.
- Los enlaces, botones y controles multimedia dentro de un mensaje conservan su
  acción y no abren el selector de reacciones.
- El menú lateral autenticado ofrece **Descargar app Android** en escritorio y
  móvil. El enlace entrega un APK instalable de Strbx CRM que inicia en
  `https://crm.strbx.com.co/login`.
- La APK se sirve desde `/downloads/strbx-crm.apk`. La variante distribuida es
  debug firmada; permite una primera instalación, pero una actualización de una
  APK firmada con otra llave requiere la llave original de publicación.

## Verificación

- Confirmar que las burbujas no tienen controles superpuestos al abrir un chat
  en Android.
- Tocar un mensaje y comprobar que aparece solo su control; abrir y usar el
  selector de reacciones.
- Usar la descarga desde el menú Android y validar que el archivo se instala y
  abre el CRM oficial.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm build`.
