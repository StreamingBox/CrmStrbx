# App Android de Strbx CRM

Este proyecto crea un APK instalable que abre `https://crm.strbx.com.co/login`
en un WebView nativo. No contiene una copia del CRM ni cambia el servidor.

## Requisitos

- JDK 17 o superior.
- Android SDK con API 36 y Android Build Tools.
- Android Gradle Plugin 8.13.2; Gradle Wrapper 8.14.3.

Configura `JAVA_HOME` y `ANDROID_HOME` para tu equipo y ejecuta en PowerShell:

```powershell
cd android
./gradlew.bat assembleDebug
```

El APK de prueba se genera en
`android/app/build/outputs/apk/debug/app-debug.apk`. Con un teléfono conectado,
la instalación de prueba es:

```powershell
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

La descarga visible en el menú del CRM se sirve desde
`public/downloads/strbx-crm.apk`. Para actualizarla tras cambiar la app, genera
el APK y copia el resultado a esa ruta antes de publicar el sitio.

La compilación debug usa una llave local de Android y sirve para pruebas. Para
actualizar una APK instalada firmada por otra llave o publicar en Google Play se
necesita la llave de publicación original y configurar una variante `release`;
no se debe reemplazar ni inventar esa llave.

## Seguridad y alcance

- Solo la navegación de primer nivel HTTPS a `crm.strbx.com.co` permanece dentro
  de la app. HTTP se bloquea y enlaces externos HTTPS, teléfono, correo o
  WhatsApp se derivan a una app externa.
- JavaScript y almacenamiento DOM están activos porque el CRM web los necesita;
  no hay puente JavaScript nativo. Cookies de terceros, contenido mixto y acceso
  a archivos locales están deshabilitados.
- El selector de Android permite adjuntar archivos; las descargas del CRM se
  guardan en Descargas usando la sesión WebView.
- La sesión queda aislada en el almacenamiento privado de esta app. La función
  requiere Internet y el sitio de producción disponible; al iniciar sesión se
  puede mantener activa hasta 30 días sin actividad. Las cookies de Better Auth
  se confirman en almacenamiento al pasar la app a segundo plano; no se guarda la
  contraseña. No incluye modo offline ni notificaciones push.
- La autorización OAuth de Google puede requerir un flujo de navegador externo y
  retorno por enlace verificado, aún no configurado para esta APK.
