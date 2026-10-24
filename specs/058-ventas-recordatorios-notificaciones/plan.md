# Plan — Ventas, vencimientos y notificaciones Android

## Constitution check antes del diseño

- **I/III:** toda fila nueva incluye tenant; los tokens se cifran y las
  consultas usan `scoped()`.
- **II:** FCM se encapsula como conector opcional `ANDROID_PUSH=on`, apagado por
  defecto. El CRM funciona sin Firebase; las credenciales pertenecen al
  operador y solo viven en el entorno del servidor.
- **IV:** `subscription_id` identifica de forma única la venta; el worker toma
  recordatorios con lease y nunca repite un envío cuyo resultado sea ambiguo.
- **V/IX:** tipos, lint, build, pruebas unitarias y un self-test E2E del flujo
  local. No se envían mensajes reales a clientes durante la validación.
- **VI:** ciclo completo por dos tablas y rutas autenticadas.
- **VII:** se fija una sola notificación a tres días, entre 10:00 y 18:00 Bogotá
  (o el día de vencimiento para planes cortos); no hay recuperación de ventas
  históricas.

## Diseño

1. Añadir la tabla tenant-scoped `sale_reminder`, única por suscripción, con
   asociación a conversación y fechas locales sin hora.
2. Agregar `POST /api/conversations/{id}/sales`. Valida el pedido y los artículos,
   registra los vencimientos idempotentemente y mueve el lead por
   `moveLeadToStage` a la etapa llamada **Cliente**, con fallback a `won`.
3. Tras la confirmación de Streaming Box, la UI registra la venta en CRM antes
   de intentar entregar los datos por WhatsApp. Un error CRM permite reintentar
   únicamente el registro; nunca vuelve a cobrar ni vender.
4. Añadir un worker Node iniciado por `instrumentation-node.ts`. Consulta la
   cola con límites por tenant, selecciona la línea original y envía por
   `sendText`. Envía solo entre las 10:00 a. m. y 6:00 p. m. Bogotá y resuelve envíos ambiguos
   como `needs_review`.
5. Añadir tabla `push_device`, ruta autenticada para registrar token y
   un adaptador aislado FCM HTTP v1. Cifra el token con AES-GCM existente y
   firma las solicitudes con credenciales de servicio solo cuando la bandera
   está encendida.
6. Actualizar la app nativa con Firebase Messaging opcional, canal Android,
   permiso runtime Android 13+, registro de token usando la sesión del WebView y
   notificación sin contenido privado. Sin parámetros FCM, el APK compila y
   funciona sin push.
7. Incrementar la versión Android conservando la firma que ya firma la APK,
   reconstruir `public/downloads/strbx-crm.apk` y verificar su certificado y
   metadatos. La instalación requiere emulador acelerado o teléfono conectado.

## Modelo de datos

- `sale_reminder`: una fila por producto/suscripción y conversación, con estado
  `pending | sending | sent | needs_review | skipped`, lease y fechas.
- `push_device`: usuario y organización, hash/token cifrado, estado y última
  actividad.
- Migración aditiva, sin backfill de ventas históricas ni alteración de chats.

## Contratos

- La ruta de venta desde chat solo acepta un usuario autenticado y una
  conversación de WhatsApp de su organización. No recibe ni guarda contraseñas,
  PIN, correo de Streaming Box ni cuerpos de mensaje.
- La ruta de token solo acepta una sesión válida; nunca devuelve tokens.
- El adaptador push no entrega el cuerpo del mensaje ni credenciales.

## Riesgos y mitigaciones

- El endpoint de venta de Streaming Box no incluye fecha de vencimiento en su
  respuesta actual. La fecha se calcula en CRM con la misma regla documentada
  por ese API: fecha calendario de Bogotá + `days` del precio confirmado. La UI
  solo usa precios cargados del catálogo y los IDs devueltos por la venta.
- Un envío WhatsApp confirmado fuera de la transacción local podría quedar
  ambiguo si el proceso cae antes de guardar el acuse. La fila pasa a revisión y
  no se reintenta automáticamente.
- FCM no se puede activar ni probar extremo a extremo sin el archivo de
  configuración Android y una cuenta de servicio Firebase. La bandera queda
  apagada hasta que exista esa configuración.
- La instalación en el teléfono real no puede observarse sin conectar ese
  dispositivo; la verificación con emulador y la firma solo cubren el APK.

## Complexity tracking

- Dos tablas y una migración son necesarias para guardar la asignación de ventas
  a conversaciones y tokens de dispositivos, con deduplicación e aislamiento.
- El worker evita introducir otro servicio/daemon: comparte el proceso existente
  y usa la base de datos para recuperar estado tras reinicios.
- FCM agrega un adaptador externo porque una APK WebView no puede recibir avisos
  con la app cerrada sin un transporte push del sistema. Se mantiene opcional.
