# Spec: contactos secuenciales y respuestas por WhatsApp Web

**Carril**: ciclo completo — añade datos persistentes al contacto y modifica el comportamiento observable de la bandeja.

## Problema

Al compartir una tarjeta de contacto desde la bandeja, los datos deben quedar disponibles en Contactos y el contacto debe poder identificarse con un consecutivo y el país de su teléfono. En transporte QR, la interfaz también muestra un contador de 24 horas que pertenece a la política de WhatsApp Cloud API, aunque el envío Web no aplica esa restricción.

## Comportamiento observable

1. Cada contacto real de la organización tiene un consecutivo estable, único y ascendente. Los contactos existentes se numeran en orden de creación; las altas posteriores continúan desde el siguiente número. Borrar un contacto no libera su número. Las identidades sintéticas exclusivas del Laboratorio no consumen consecutivos.
2. La pantalla presenta `Cliente #000001` y, cuando el teléfono identifica un país, su bandera. El nombre registrado del contacto se conserva como dato secundario.
3. En una conversación WhatsApp, “Enviar contacto” registra o actualiza la tarjeta en Contactos y la comparte en el chat. Si ese teléfono ya existe, conserva el consecutivo y no duplica el contacto.
4. Si falla el envío de la tarjeta, el CRM conserva la ficha y muestra el error de envío; el operador no pierde los datos capturados.
5. En transporte WhatsApp Web desaparecen el contador y los avisos de la ventana de 24 horas. WhatsApp Cloud API conserva su ventana y sus restricciones actuales.
6. La ventana de atención sigue significando 24 horas desde el último mensaje entrante en Cloud API y se renueva cuando el cliente vuelve a escribir.

## Aceptación

- La migración asigna un consecutivo a cada contacto real actual, sin colisiones por organización; las fichas que solo tienen conversaciones de prueba quedan sin número.
- Dos altas simultáneas reciben números distintos; una baja no provoca reutilización.
- Una tarjeta nueva aparece en Contactos con teléfono, nombre original, número consecutivo y bandera cuando se conoce el país.
- Reenviar la tarjeta de un teléfono ya registrado no crea un duplicado ni cambia su consecutivo.
- WhatsApp Web envía una tarjeta vCard al chat y el mensaje aparece en el historial.
- En QR no se muestra `Ventana abierta`, el tiempo restante ni el bloqueo por plantilla; en Cloud API sí.
- Una sola cuenta Web continúa siendo el alcance soportado. No se agrega soporte multi-sesión en este cambio.

## Decisiones y límites

- La numeración es por organización, empieza en uno y abarca todos los contactos actuales y futuros, incluidos archivados e importados; excluye únicamente identidades sintéticas del Laboratorio.
- El país se deriva del número internacional con una biblioteca de numeración telefónica; no se deduce por la ubicación del negocio.
- El consecutivo es una etiqueta; el nombre y teléfono originales siguen guardados y editables.
- La revisión de la arquitectura confirma que hoy existe un único cliente QR global. Varias cuentas escaneadas y selección de número para responder quedan fuera de esta feature y requieren un diseño independiente.
- No cambia el comportamiento de la API de WhatsApp Cloud ni la ventana de Instagram, Messenger o TikTok.
