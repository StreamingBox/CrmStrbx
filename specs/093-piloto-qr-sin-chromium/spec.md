# Piloto de WhatsApp QR sin Chromium

Fecha: 2026-12-04. Prueba planificada para el 5 de diciembre, hora Bogotá.

Carril ligero. Es un ejecutable de ensayo separado, sin migración de MariaDB ni cambios a contratos, rutas o reglas comerciales del CRM. La integración de un motor de producción tendrá su propia especificación.

## Recorrido

1. El operador inicia un contenedor privado y vincula por QR únicamente una línea nueva de ensayo. El ejecutable comprueba el número vinculado antes de habilitar envíos.
2. La línea recibe mensajes directos de prueba. Se guarda antes del acuse una huella deduplicable de cada evento directo y métricas del lote. El operador consulta los recuentos sin registrar contenidos ni números en los registros.
3. El operador puede enviar manualmente un texto de ensayo con identificador de ejecución a un único destinatario configurado. El primer piloto limita el volumen y solo confirma lo que informó la biblioteca. Una salida incierta queda registrada para cotejo con el teléfono.
4. Es posible detener y reanudar la sesión, respaldar su estado cifrado en frío y restaurar el respaldo en un volumen de ensayo distinto. El respaldo se verifica antes de usarlo.
5. Se registran memoria y CPU del contenedor junto con el momento de conexión, reposo, mensajes y reinicio. Hay una cota independiente para la RAM del piloto.

## Aceptación

- Preparación previa: imagen construida, prueba offline del almacén cifrado, deduplicación y ritmo de envío, comprobación de arranque sin credenciales válidas y respaldo del estado de trabajo.
- Validación con la línea: misma identidad después de reiniciar sin escanear otro QR, mensajes observados en ambos sentidos, eco desde el teléfono y recepción de los mensajes emitidos durante una desconexión. Comparar los recuentos con el teléfono antes de dar por confirmado cada caso.
- Medir reposo, reconexión y sincronización inicial. La comparación de RAM con Chromium usa la misma línea y carga en ventanas separadas. La primera prueba de texto no califica adjuntos, grupos, citas, edición y demás funciones para producción.

## Principios

Una sesión experimental, números explícitos, sin puertos publicados, sin credenciales CRM ni base CRM, sesión cifrada y ningún envío automático. Las claves permanecen fuera de Git y de la imagen, montadas en solo lectura durante el ensayo. El ejecutable usa funciones públicas de `whatsapp-rust`, fijado por commit. El diseño y el código del piloto son propios de Strbx.
