# Saludo inicial real, sin agente de IA

`node scripts/e2e-marketplace-greeting.mjs` usa una base MariaDB desechable
llamada exactamente `strbx_greeting_test`; rechaza cualquier otra base. Primero
deben aplicarse las migraciones normales del CRM a esa base. El sender es una
implementación ficticia que registra la entrega localmente: no llama a WhatsApp.
`--bundle-only` prepara un bundle autocontenido para ejecutarlo en una red Docker
aislada. No necesita credenciales ni datos de producción.

1. Crear una primera entrada de «Hola. ¿Sigue estando disponible?» con enlace de
   Marketplace, perfil apagado/sin cerebro y respuesta rápida `/saludo`.
2. Ejecutar doce ingestas de la misma entrada. Debe existir una sola intención.
3. Ejecutar dos procesos Node compitiendo por la intención: un único envío,
   texto configurado exacto y cuenta QR original.
4. Pausar el chat o responder manualmente antes de entregar: se omite el saludo.
5. Cambiar la cuenta QR: requiere revisión; nunca usa otra línea.
6. Simular reinicio con estado `sending` vencido y entrega incierta que pudo
   salir: ambos quedan en revisión y las siguientes pasadas no reenvían.
7. Simular desconexión previa: vuelve a pendiente y luego se confirma una vez.
8. Cambiar el saludo después de encolar: se usa el texto actualizado.
9. Historial, grupo, entrada antigua y organización incorrecta: no se encolan.
10. Historial seguido de evento vivo reciente: una intención y un solo saludo.

En producción: activar `MARKETPLACE_GREETING=on`, verificar el texto en Agente y
comprobar el siguiente mensaje elegible real. No reenviar a chats ya atendidos ni
enviar pruebas a clientes como parte del despliegue.

Reinicio: sin abrir una pantalla del CRM, las cuentas con conexión automática
deben recuperar sus sesiones QR; comprobar los eventos de autenticación y sesión
lista en el log del proceso. Una cuenta desconectada manualmente sigue apagada.
