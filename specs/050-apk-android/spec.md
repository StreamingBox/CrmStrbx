# 050 — App Android para Strbx CRM

Carril ligero. No modifica la aplicación web, su API ni su modelo de datos.

## Problema

El propietario quiere instalar en Android una app del CRM que ya usa en
`https://crm.strbx.com.co/`, no una app de Streaming Box ni una copia del CRM.

## Comportamiento observable y criterios de aceptación

- La app instalada se llama **Strbx CRM** y carga el sitio real empezando por
  `https://crm.strbx.com.co/login`.
- El inicio de sesión ocurre dentro de la app; sus cookies permanecen en el
  almacenamiento privado de Android y no se transfieren a otras apps.
- La navegación del CRM permanece en la app solo para el origen HTTPS exacto
  `crm.strbx.com.co`. Los enlaces externos seguros se abren fuera de ella; HTTP
  no cifrado se bloquea.
- El botón Atrás recorre el historial web antes de salir de la app.
- El selector del sistema permite adjuntar archivos desde el CRM.
- La app no incorpora puente JavaScript nativo ni guarda credenciales fuera del
  almacén WebView. Requiere conexión a Internet y el servidor CRM disponible.
- Se puede generar un APK de depuración instalable y validar su firma. Una
  versión firmada para actualizar una instalación previa o distribuir en Play
  Store requiere la llave de publicación original, que no forma parte de este
  cambio.

## Fuera de alcance

- No es cliente offline ni incluye sincronización en segundo plano, notificaciones
  push o integración nativa con WhatsApp.
- No modifica ni despliega el CRM en producción; el WebView consume el dominio
  existente.
- No configura una firma de publicación sin la llave de firma del propietario.

## Constitution check

- Respeta el Principio I y las restricciones de seguridad: solo navega el origen
  oficial bajo TLS, no agrega servicios ni credenciales y no expone una interfaz
  JavaScript a páginas web.
- No toca datos, tenant, API ni persistencia del servidor (Principios II/VI).
- El comportamiento se verifica construyendo e instalando en un Android conectado;
  si no hay dispositivo, la verificación de interacción real queda anotada como
  pendiente y no se declara completa (Principios V/IX).
