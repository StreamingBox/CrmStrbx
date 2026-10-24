# Notificaciones Android (FCM)

Las notificaciones push son opcionales y quedan apagadas por defecto. Usan
Firebase Cloud Messaging, requieren Google Play Services en el teléfono y el
permiso de notificaciones del sistema en Android 13 o superior.

## Configuración de la aplicación

1. En Firebase crea o selecciona el proyecto y registra una aplicación Android
   con el identificador `co.strbx.crm`.
2. Obtén `apiKey`, `mobilesdk_app_id`, `project_id` y `project_number` de la
   configuración de esa aplicación.
3. Compila el APK entregando esos cuatro valores como propiedades Gradle o
   variables de entorno `FIREBASE_API_KEY`, `FIREBASE_APP_ID`,
   `FIREBASE_PROJECT_ID` y `FIREBASE_SENDER_ID`. Son identificadores de cliente;
   no incluyas una clave privada en el APK.

La compilación funciona sin esos valores, pero no registra tokens ni recibe
notificaciones.

## Configuración del servidor

1. En Google Cloud/Firebase crea una cuenta de servicio con permiso para enviar
   mensajes de Firebase Cloud Messaging al proyecto.
2. Codifica su archivo JSON como Base64 y guarda el resultado, de forma privada,
   en el entorno de la VPS como `FCM_SERVICE_ACCOUNT_JSON_BASE64`.
3. Establece `ANDROID_PUSH=on` y reinicia el servicio del CRM.

La APK y la VPS deben usar el mismo proyecto Firebase. Si se activa FCM después
de publicar la APK, recompila y vuelve a publicar la APK con los cuatro valores
del proyecto antes de esperar notificaciones en el teléfono.

La llave privada no debe quedar en Git, la APK, el navegador ni logs. Los tokens
que registra la aplicación quedan cifrados en MariaDB. Si falta la credencial,
el proyecto no coincide o FCM rechaza la petición, el CRM no revela el error ni
detiene la bandeja o el envío de WhatsApp. Los avisos muestran texto genérico,
sin el nombre del contacto ni el contenido de sus mensajes.
