# Notificaciones Android (FCM)

Las notificaciones push usan Firebase Cloud Messaging (FCM) y Google Play
Services. Firebase se inicializa al iniciar Android, antes de que pueda arrancar
el servicio push en segundo plano. El servidor envía mensajes de datos de alta
prioridad y la APK publica un aviso local por cada mensaje o recordatorio.

En Android 13 o superior hay que permitir las notificaciones del sistema. Si el
permiso se rechazó, la APK ofrece abrir los ajustes de notificaciones y vuelve
a registrar el teléfono al regresar a la app.

## Configuración de la aplicación

1. En Firebase crea o selecciona el proyecto y registra una aplicación Android
   con el identificador exacto `co.strbx.crm`.
2. Descarga `google-services.json` para esa aplicación y guárdalo en
   `android/app/google-services.json`. Gradle verifica el paquete Android y
   extrae `apiKey`, `mobilesdk_app_id`, `project_id` y `project_number`.
3. Como alternativa, entrega esos cuatro valores como propiedades Gradle o
   variables de entorno `FIREBASE_API_KEY`, `FIREBASE_APP_ID`,
   `FIREBASE_PROJECT_ID` y `FIREBASE_SENDER_ID`. Son identificadores de cliente;
   no incluyas la clave privada del servidor en la APK. Para exigir la
   configuración en un release usa `-PrequireFirebasePush=true`.

La compilación funciona sin esos valores, pero no registra tokens ni recibe
notificaciones. La APK y el servidor deben tener el mismo proyecto Firebase.

## Configuración del servidor

1. En Google Cloud crea o selecciona una cuenta de servicio con el rol
   `Firebase Cloud Messaging API Admin` en el mismo proyecto. Descarga su JSON
   de clave privada.
2. Codifica el JSON de cuenta de servicio como Base64 y guarda el resultado,
   de forma privada, en la VPS como `FCM_SERVICE_ACCOUNT_JSON_BASE64`.
3. Establece `ANDROID_PUSH=on` y reinicia el servicio del CRM.

El directorio privado preparado en la VPS es
`/opt/strbx/shared/secrets/firebase/`. Ahí se puede dejar `google-services.json`
y `service-account.json` por SFTP. La cuenta de servicio es privada; no la
envíes por chat ni la agregues al repositorio.

Si se activa FCM después de publicar la APK, recompílala y vuelve a publicarla
con los cuatro valores del proyecto antes de esperar notificaciones en el
teléfono. Al volver a primer plano, la APK obtiene y registra de nuevo el token
FCM para recuperar registros que hayan fallado temporalmente.

La llave privada no debe quedar en Git, la APK, el navegador ni logs. Los tokens
que registra la aplicación quedan cifrados en MariaDB. Si falta la credencial,
el proyecto no coincide o FCM rechaza la petición, el CRM no revela el error ni
detiene la bandeja o el envío de WhatsApp. Los avisos muestran texto genérico,
sin el nombre del contacto ni el contenido de sus mensajes.

En Xiaomi, Android puede restringir procesos en segundo plano por ahorro de
batería. Para recibir avisos con mayor fiabilidad, permite las notificaciones
de Strbx CRM y selecciona el modo de batería sin restricciones para la app.
Forzar la detención desde Android bloquea las notificaciones hasta que se abra
la app otra vez.
