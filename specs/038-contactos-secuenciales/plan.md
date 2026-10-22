# Plan: contactos secuenciales y respuestas por WhatsApp Web

**Fecha**: 2026-10-21
**Spec**: [spec.md](spec.md)

## Resumen

Asignar un número estable por organización a cada contacto, mostrar su etiqueta y bandera, guardar y compartir tarjetas vCard desde el compositor QR, y ocultar únicamente en WhatsApp Web la ventana de atención de Cloud API.

## Puerta constitucional antes del diseño

- Seguridad y multitenencia: el contador pertenece a `organization`; toda asignación se hace con el `organizationId` autenticado y el índice único también tiene ese alcance.
- Soberanía: el país se interpreta localmente a partir del teléfono; no se envían datos a un servicio externo.
- Idempotencia: una tarjeta con teléfono existente reutiliza su contacto y número; la clave existente de WhatsApp impide duplicados concurrentes.
- Datos/contrato: al tocar el esquema se usa ciclo completo. La migración es aditiva, rellena contactos actuales y no modifica claves de identidad.
- Ventanas: Cloud API mantiene la regla; el transporte Web omite esa política tanto en el DTO de bandeja como en el compositor.
- Complejidad: no se construye multi-sesión ni se cambia el singleton QR.

## Diseño

- Postgres: `contact.client_number` nullable para excluir identidades sintéticas del Laboratorio, y único por organización cuando está asignado; `organization.last_contact_number` actúa como contador atómico que no retrocede al borrar contactos.
- Migración: asignar números actuales por `created_at, id`, excluyendo contactos con conversaciones exclusivamente de prueba; inicializar el contador al máximo y crear índice único.
- Servicio de contactos: reservar números en una sola actualización SQL y usarlo desde ingesta, alta manual, importación y seed; el Laboratorio no reserva números.
- Tarjetas: guardar por identidad telefónica antes del envío; crear vCard con whatsapp-web.js en el adaptador QR; dejar la ficha guardada si el transporte falla.
- País: `libphonenumber-js` interpreta números internacionales y la UI convierte el código ISO a emoji de bandera.
- Interfaz: DTOs internos agregan el consecutivo y bandera; bandeja y directorio priorizan `Cliente #...` y conservan el nombre real como subtítulo.
- Ventana: centralizar política por transporte. En WhatsApp Web se marca abierta sin vencimiento, se oculta el reloj en UI y el cerebro recibe el estado correcto; Cloud API no cambia.

## Puerta constitucional tras el diseño

- Aislamiento por organización conservado en el contador, el índice y cada consulta.
- Las altas atómicas evitan repetir consecutivos en solicitudes concurrentes; los fallos pueden dejar huecos, nunca reutilizar números.
- La tarjeta se valida como teléfono internacional; la bandera no sustituye validación ni identidad.
- La política temporal se decide por canal y transporte; solo el WhatsApp Web omite la ventana de Cloud API.
- Multi-sesión queda fuera y no se insinúa como función disponible.

## Verificación prevista

- Revisar tipos, lint y build.
- Revisar en navegador la tarjeta guardada/enviada, etiquetas en Contactos y Bandeja, QR sin reloj y Cloud API con la ventana visible.
- Inspeccionar el esquema y migración generados sin ejecutar una migración sobre la base remota hasta que el artefacto esté completo.

## Complejidad

| Parte | Motivo | Alternativa descartada |
|---|---|---|
| Contador en organización + número en contacto | Etiqueta estable, por negocio y segura ante concurrencia y borrados | Contar filas o extraer el máximo del nombre reutilizaría números tras borrados y fallaría con altas simultáneas |
| Dependencia de parsing telefónico | Los prefijos compartidos como `+1` no identifican por sí solos un país | Tabla parcial de prefijos daría banderas incorrectas |
