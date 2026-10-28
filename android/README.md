# App Android de Strbx CRM

Este proyecto crea un APK instalable que abre `https://crm.strbx.com.co/inbox`
en un WebView nativo. Si no existe una sesión válida, el CRM redirige al login.
No contiene una copia del CRM ni cambia el servidor.
Su `versionName` y `versionCode` se calculan desde `package.json`, para que cada
release sea una actualización de Android y no una reinstalación de igual o menor
versión.

## Requisitos

- JDK 17 (recomendado y usado por el build de producción).
- Android SDK con API 36 y Android Build Tools.
- Android Gradle Plugin 8.13.2; Gradle Wrapper 8.14.3.

Configura `JAVA_HOME` apuntando a un JDK 17 y `ANDROID_HOME` para tu equipo. Por
ejemplo, en PowerShell:

```powershell
$env:JAVA_HOME = "C:\ruta\a\jdk-17"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
cd android
./gradlew.bat assembleDebug
```

El APK de desarrollo se genera en
`android/app/build/outputs/apk/debug/app-debug.apk`. Con un teléfono conectado,
la instalación de prueba es:

```powershell
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

La descarga de producción debe ser una compilación `release`, firmada siempre
con la misma llave. Android no permite actualizar una instalación con otra llave.
El APK que actualmente se distribuye usa el certificado SHA-256
`A79790ECA8B268F095729F726E72273ED4B86F4BE498DB971786515D7250AB30`.
Conserva su llave privada fuera del repositorio y de Git; nunca la regeneres ni
subas `signing.properties` o un keystore.

Para preparar este equipo, conserva la llave privada original en un archivo
persistente fuera del repositorio y crea `android/signing.properties` a partir
de `android/signing.properties.example`. Antes de publicar, verifica que el
certificado de la nueva APK tenga exactamente la huella anterior:

```powershell
$env:JAVA_HOME = "C:\ruta\a\jdk-17"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
cd android
./gradlew.bat assembleRelease
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0\apksigner.bat" verify --print-certs app/build/outputs/apk/release/app-release.apk
Copy-Item app/build/outputs/apk/release/app-release.apk ../public/downloads/strbx-crm.apk
```

No publiques si la huella no coincide. El menú usa una URL con versión para que
Android no vuelva a descargar una APK vieja desde la caché.

Si una instalación anterior fue firmada con una llave distinta, Android exige
desinstalar esa copia antes de instalar esta firma; eso borra sus datos locales.
Después de instalar el release firmado, las actualizaciones siguientes conservan
la misma identidad y suben automáticamente el `versionCode` junto con CRM.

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
