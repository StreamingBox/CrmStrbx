# Agente externo con Claude — piloto

Precondición: complemento Compose del agente instalado, llave/modelo activos
en Ajustes → IA y un teléfono de prueba en la allowlist. El interruptor global
puede permanecer apagado durante las pruebas de sandbox.

1. Ejecutar el bundle de `scripts/e2e-agent-pilot.ts` dentro del contenedor CRM.
   Debe leer el perfil por `/api/bot/profile` y recibir una llamada de función
   real por el proxy Claude. Esa función de ejemplo no se ejecuta.
2. Un despacho con firma incorrecta debe responder 401/403.
3. Un contacto sintético archivado y una conversación `is_test` reciben un
   saludo por el despacho real de Nea. La respuesta se almacena como IA en
   el CRM, sin llamar al transporte WhatsApp.
4. Reenviar el mismo despacho debe acusar recibo sin duplicar respuestas.
5. «Quiero hablar con una persona» debe producir un handoff y apagar la IA
   del chat. El script borra exclusivamente los datos sintéticos que creó y
   notifica el olvido a Nea.
6. Con `--laboratory`, debe quedar una corrida real en Laboratorio con todos
   los casos completados por el agente y el juez, incluso con el interruptor
   apagado. El puntaje mide el perfil guardado, no la salud de la integración.
7. Desde la UI del CRM, encender Agente y escribir desde el teléfono de prueba.
   Solo ese teléfono puede recibir atención automática. Otros chats siguen
   fuera del piloto. El envío al teléfono requiere disponer del tester real;
   no se simula afirmando que se ejerció WhatsApp.
