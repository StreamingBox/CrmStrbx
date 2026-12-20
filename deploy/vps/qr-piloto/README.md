# Piloto QR sin Chromium

Este piloto opera una única línea nueva de ensayo desde una terminal privada. Es un ejecutable propio de Strbx sobre `whatsapp-rust`, separado del CRM. La sesión y el registro de la prueba usan SQLCipher. El registro guarda huellas y contadores de eventos, sin contenido ni números legibles. La prueba inicial cubre QR, texto, eco del celular, persistencia y recursos.

## Preparación

Desde este directorio, en una máquina Linux con Docker:

```bash
docker build -t strbx-qr-piloto:0.1.0 .
sudo bash operar.sh verificar
sudo bash operar.sh respaldo
```

El comando `verificar` corre con la red deshabilitada. Comprueba cifrado, rechazo de clave incorrecta, deduplicación, salida incierta y límites persistentes tras reabrir. El contenedor se ejecuta sin privilegios y sin publicar puertos.

## Inicio con la línea nueva

1. Ten listos el teléfono de la línea nueva y un segundo teléfono receptor de prueba. Usa dos números distintos, solo dígitos en formato internacional. Copia `ensayo.env.example` a `ensayo.env` y conserva permisos `0600`.
2. En una terminal SSH privada, inicia con `sudo bash operar.sh iniciar`. El comando toma y verifica un respaldo en frío antes de arrancar. Escanea el QR desde los dispositivos vinculados de la línea nueva. La asociación con otro número detiene el proceso. El QR caduca con la sesión de vinculación y se muestra solo en la terminal, con los logs de Docker desactivados.
3. En una segunda terminal, inicia `sudo bash operar.sh medir 180 rust-inicial` para guardar RAM, CPU, cantidad de procesos y pico del contenedor en cgroup v2. Puedes iniciarlo antes de escanear. El intervalo nominal es de cinco segundos más el tiempo de cada consulta; `NA` indica ausencia de dato de pico.
4. Desde el receptor envía `STRBX PRUEBA entrada-1` a la línea nueva. En la terminal usa `estado` y contrasta el contador. Para probar la salida, escribe `enviar` y comprueba el mensaje en el receptor. Solo permite texto de ensayo al destino configurado, un envío por minuto y seis en 24 horas. Si la salida queda incierta, coteja el teléfono antes de hacer otra prueba.
5. Envía un texto de prueba desde el teléfono de la línea nueva al receptor y verifica el contador `propios`. Ejecuta `salir`, envía otro mensaje desde el receptor con la sesión detenida, reanuda con `iniciar` y confirma que llega una sola vez. La misma línea debería reconectar con su sesión persistente.
6. Termina con `salir` y ejecuta `sudo bash operar.sh respaldo`. Anota duración, muestras, recuentos observados en ambos teléfonos, si hubo otro QR y cualquier interrupción. Hora del registro de métricas en UTC. Hora de operación en Bogotá.

## Respaldo y recuperación

Cada inicio exige una copia verificada de las bases del piloto con el contenedor detenido. `respaldos/<ID>` contiene `datos.tar.gz` y su suma SHA-256. Los archivos de clave están en `claves/` y se necesitan para abrir la copia. Custodia las claves en el almacenamiento privado del operador, por separado del archivo de respaldo. El estado y las claves se conservan al detener la prueba.

`sudo bash operar.sh restaurar <ID>` comprueba la suma y los archivos y extrae en un directorio nuevo de revisión, sin pisar el estado del piloto. Para una recuperación real se comprueba la copia con sus claves y red deshabilitada antes de volver a vincularla.

## Medición y decisión

- El piloto tiene un techo de 512 MiB y un solo CPU. Si se detiene al alcanzar el límite, conserva la muestra y el resultado como evidencia del pico.
- Mide arranque, reposo, recepción, envío, desconexión y reanudación. Registra mediana y pico por fase. El valor de pico del cgroup abarca la vida de ese contenedor.
- Para una comparación equivalente con Chromium, usa la misma línea nueva en momentos separados, midiendo memoria de cada motor y evitando dos emisores en paralelo. La referencia de las dos líneas comerciales del 4 de diciembre es de contexto, con carga distinta.
- Antes de una integración productiva deben validarse adjuntos, citas, estados, LID, grupos, reintentos sin duplicados y coexistencia con entregas, soporte y recordatorios. La especificación de ese cambio incluirá respaldo de MariaDB, archivos y sesiones y reversión por línea.

Especificación del piloto en [specs/093-piloto-qr-sin-chromium](../../../specs/093-piloto-qr-sin-chromium/spec.md).
