# Plan — Línea WhatsApp Rust desde la Bandeja

## Modelo y contrato

- Añadir `connector` a `whatsapp_web_account`, `varchar/text NOT NULL DEFAULT 'web'`; migración Drizzle aditiva. Los datos actuales conservan el transporte web.
- Un único registro `connector = rust` por organización representa la línea piloto fija. `autoConnect` habilita reconexión de la sesión ya emparejada.
- Servicio interno Rust: `GET /status`, `POST /connect`, `POST /stop` y `POST /send`; todos requieren bearer secreto. La aplicación Next consulta el QR/estado y nunca expone el secreto al navegador.
- Ruta interna CRM `POST /api/internal/whatsapp-rust/inbound`: bearer, identidad de cuenta Rust verificada en MariaDB, validación Zod y llamada a la ingesta compartida. El servicio solo confirma el lote Rust cuando el CRM confirmó el guardado; la llave `waMessageId` hace idempotente la repetición.

## Recorrido de conexión y mensajes

1. Persistir la línea Rust fija, su número esperado y modo manual en la configuración del registro; mostrar la tarjeta piloto aparte del asistente Chromium.
2. El sidecar conserva SQLCipher en volumen privado, controla QR y valida el número vinculado antes de declararse listo.
3. El hook durable Rust entrega mensajes individuales de texto al CRM por HTTP interno con timeout; rechaza grupos, estados y mensajes propios.
4. El CRM normaliza la identidad, ingiere con `whatsappWebAccountId`, fija `aiEnabled=false` y omite saludo, despacho, códigos y ausencia para esta cuenta.
5. `prepareSend` resuelve `connector` de la cuenta. El texto manual se valida como conversación individual con mensaje entrante previo y se envía al servicio Rust. La respuesta se persiste con el ID remoto.
6. El sidecar comparte solo red interna Docker, tiene límite de memoria/CPU, usuario no privilegiado, volumen persistente y healthcheck. No publica puerto host.

## Seguridad y fallos

- Secreto distinto para control CRM↔sidecar y llave SQLCipher; ambos solo en `.env` de la VPS.
- Número esperado fijo por entorno/servidor y comprobado dentro del cliente Rust; el endpoint no acepta cambiarlo desde el navegador.
- No se registran QR, token, texto entrante ni credenciales.
- Si falla el CRM al guardar entrantes, el hook durable no confirma y WhatsApp puede repetir; MariaDB deduplica por ID.
- Si falla el envío o su resultado queda incierto, se reporta error y no se reintenta automáticamente.
- Si el sidecar no está configurado o sano, la sección lo informa y las sesiones `web` siguen igual.

## Verificación y reversión

- Pruebas de unidad para validación de teléfono/identidad, política manual-only, elección de conector y cuerpos de ruta.
- Ejecutar typecheck, lint, tests y build; compilar/verificar Rust y Compose.
- Pruebas sin red para SQLCipher y deduplicación; prueba en vivo pendiente de que el operador escanee el QR y confirme recepción/respuesta con un segundo número.
- Reversión: apagar el servicio/flag y dejar el registro Rust detenido. No borrar la fila, la sesión cifrada, conversaciones, mensajes ni volúmenes. La migración no se revierte.
