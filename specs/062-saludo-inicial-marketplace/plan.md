# Diseño

1. Clasificador puro: valida dominio/ruta y texto genérico sin descargar Facebook.
2. Outbox `marketplace_greeting`, clave primaria por conversación y ámbito de
   organización. La ingesta encola después de guardar y publicar el entrante.
3. Worker con transición atómica `pending → sending`, lease y recuperación
   conservadora. Las sesiones QR y `sendText` siguen dentro del CRM.
4. `origin=template` identifica el texto guardado; el sender verifica también
   la cuenta QR esperada antes de contactar WhatsApp.
5. Bandera apagada por defecto, persistencia aditiva, estado visible en Agente.

La automatización inicial es la excepción concreta autorizada por el operador a
la regla de no ejecutar turnos del agente dentro del CRM. El resto de la atención
comercial sigue en el cerebro externo o con una persona.
