# Plan — 039 Varias sesiones de WhatsApp Web

1. **Datos**: agregar `whatsapp_web_account`; guardar el `whatsapp_web_account_id`
   de la conversación; migrar la cuenta existente a `strbx-crm`, preservar la
   carpeta LocalAuth y asignar a esa cuenta los hilos WhatsApp previos.
2. **Runtime**: cambiar el singleton por un registro de clientes en memoria,
   indexado por ID de cuenta; aislar credenciales y estado, mantener la misma
   configuración de Chromium y detener/reintentar sesiones individualmente.
3. **API y ajustes**: listar cuentas de la organización, crear/iniciar una nueva,
   reanudar una existente y desconectar una sola; renderizar QR y estado por
   tarjeta con actualización periódica.
4. **Enrutamiento**: persistir la cuenta en ingesta normal y manual; resolver
   respuestas, adjuntos, vCards y ubicaciones con la cuenta del hilo; descargar
   multimedia pendiente desde la cuenta original.
5. **Bandeja y estado**: devolver el teléfono de negocio en el DTO, mostrarlo en
   el encabezado y tratar el canal conectado como disponible si al menos una
   sesión está lista.
6. **Compatibilidad**: mantener la firma de mensajes idempotente incluyendo el
   ID de cuenta para que dos teléfonos no colisionen; preservar WhatsApp Cloud
   API y canales sociales sin cambios.

## Riesgos y mitigaciones

- Cada `Client` crea su propio navegador; el consumo de memoria y CPU crece con
  cada sesión. La interfaz no impone un límite artificial, pero la cantidad
  práctica depende del servidor y debe observarse al habilitar líneas.
- Un hilo antiguo sin cuenta por datos incompletos no debe enviar por una línea
  arbitraria; la API debe devolver un error claro salvo que exista exactamente
  una cuenta lista para asignarle.
- La versión local de `whatsapp-web.js` confirma que `LocalAuth.clientId`
  separa instancias con IDs alfanuméricos, guion o guion bajo. Se conserva
  `strbx-crm` para recuperar la sesión antigua.

## Verificación

Ejecutar generación de migración, `pnpm typecheck`, `pnpm lint`,
`pnpm build` y revisión del diff. La validación de QR y mensajes con dos teléfonos
requiere una prueba manual en el servidor con dos cuentas autorizadas.
