# Spec: banderas de país en etiquetas de contacto

**Carril**: ligero — ajuste de presentación de la etiqueta existente; no cambia
el modelo de datos ni contratos publicados.

## Problema

En algunas combinaciones de navegador y fuente, los indicadores de país se ven
como letras (`co`, `us`) en lugar de una bandera. Además, los contactos cuya
identidad contiene `@` no deben recibir una bandera, aunque haya un teléfono
asociado.

## Comportamiento observable

- Las etiquetas `Cliente #......` muestran el emoji de bandera correspondiente
  al país del teléfono, con una fuente de emoji explícita.
- Si la identidad del contacto contiene `@`, no se muestra bandera.
- Sin país identificable, se conserva la etiqueta sin prefijo.
- Se mantiene el consecutivo y el nombre del contacto; no se modifica ningún
  dato guardado.

## Fuera de alcance

- Cambiar la resolución de identidad o los teléfonos almacenados.
- Añadir dependencia de terceros o descargar imágenes de banderas en runtime.
