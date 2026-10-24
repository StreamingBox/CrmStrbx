# 049 — Entregas de cuentas de Streaming Box desde el CRM

**Carril:** ligero (pantalla administrativa sobre una API externa; sin nueva base de datos CRM ni contrato propio).

## Problema

El operador atiende pedidos desde el CRM, pero debe cambiar a Streaming Box para
buscar al usuario, revisar inventario y entregar una cuenta. Se necesita una
pantalla que use la API administrativa existente y mantenga la API como fuente
de verdad.

## Comportamiento observable

- La sección **Ventas** solo se muestra cuando `STREAMING_BOX_SALES=on` y para
  roles CRM con permiso de configuración; apagada por defecto, no afecta el CRM.
- El operador inicia sesión en Streaming Box desde el navegador. Las cookies
  seguras las conserva el navegador; el CRM no persiste contraseña ni cookies.
- La pantalla comprueba la sesión y rol `admin` de Streaming Box y permite
  cerrar esa sesión. Una cuenta no administradora no puede usar las operaciones.
- El operador busca y selecciona explícitamente un usuario de Streaming Box,
  una plataforma, un precio/duración activo y una cuenta de inventario disponible.
- En la venta iniciada desde un chat, las plataformas son buscables y el stock
  se consulta en `GET /admin/sales/inventory` de Streaming Box. El inventario
  prioriza stock directo e incluye equivalencias activas cuando el stock directo
  está agotado; solo stock positivo
  confirmado puede seleccionarse. Stock agotado o no verificable queda
  bloqueado.
- En el inventario de un chat, se asigna al azar una cuenta disponible de stock
  directo; si no hay stock directo, se usa una equivalencia activa. La lista
  manual mantiene un orden estable y permite reemplazar la asignación automática.
  Al refrescar se conserva la selección vigente si sigue disponible; al agregar
  una cuenta al pedido se asigna otra al azar entre las que quedan. Las cuentas
  ya agregadas quedan identificadas y no se pueden duplicar.
- Un chat individual de WhatsApp puede recibir la entrega aunque el teléfono no
  esté visible, si el backend confirma que el contacto conserva un destino válido
  para el transporte configurado (teléfono, BSUID o identidad LID/JID). La UI no
  debe confundir «sin teléfono visible» con «sin destino»; si no hay ninguna
  identidad utilizable, bloquea la venta antes de cobrar.
- Si se entrega una equivalencia, la UI la identifica antes de confirmar. La
  lista, confirmación y resultado distinguen el producto/precio cobrado de la
  plataforma real entregada. La API vuelve a validar que la equivalencia siga
  activa y registra ambas plataformas.
- Antes de vender se presenta una confirmación con destinatario, producto,
  duración, valor/moneda y saldo que informa la API. No se realiza ninguna
  escritura por navegar, buscar, seleccionar o abrir una conversación.
- Solo la confirmación expresa del operador llama una vez a
  `POST /admin/inventory/:id/sell`. Errores ambiguos no reintentan la venta.
- Tras el éxito se muestra el código de pedido y la respuesta de entrega de la
  API, con acción de revelar/copiar los datos sensibles; nunca se escriben en
  logs ni almacenamiento del CRM.
- El emparejamiento no se infiere por teléfono: el endpoint de usuarios no
  busca por teléfono y el operador identifica al usuario por email, nombre o ID.
- Si CORS, sesión, permisos o API no están disponibles, se muestra un error
  claro y no se intenta vender.

## Decisiones y límites

- Integración directa desde el navegador, como prescribe
  `docs/integrations/crm-api.md`, usando `credentials: include` y HTTPS. No se
  agrega una llave maestra al bundle, una réplica de datos ni un proxy que
  almacene credenciales.
- Las rutas administrativas de Streaming Box vuelven a validar permisos; el
  guardado del menú CRM no sustituye el rol `admin` externo.
- No se manda mensaje de WhatsApp automáticamente. La venta crea pedido,
  suscripción, descuenta saldo y puede notificar por correo; es una acción
  financiera que exige confirmación.
- Sincronizar conversaciones de WhatsApp con usuarios registrados queda fuera
  hasta que exista un mapeo confiable por email/ID.
- No se infieren números ni se relaja la validación de una equivalencia del API;
  la app solo representa lo confirmado por el servidor.
- La venta requiere CORS de producción correcto para `crm.strbx.com.co` y una
  cuenta activa `admin` de Streaming Box. No se prueban escrituras reales.

## Verificación

- Pruebas unitarias del cliente API: cookies incluidas, refresh único,
  autenticación/rol, y venta sin reintentos automáticos.
- Puertas: typecheck, lint, tests y build.
- Prueba de interfaz en navegador usando respuestas simuladas: login, selección,
  confirmación, éxito/error y sesión no-admin. No se ejecutan ventas reales.

## Revisión constitucional

- Principios I/III: no se copia inventario ni identidad; la API externa mantiene
  sus validaciones administrativas y financieras.
- Principios II/VI: conector opt-in y especificación creada antes del código.
- Principio V: pruebas de seguridad/flujo y revisión sin registros de secretos.
- Principio IX: recorrido de interfaz simulado y se explican las dependencias de
  CORS y credenciales antes de considerar habilitada la función en producción.
