# Recuperar sesión al consultar códigos

Fecha: 2026-11-04. Carril ligero: corrección del conector y su interfaz;
sin migraciones ni cambios de contrato publicado.

La cookie de acceso de Streaming Box vence a los 15 minutos. El cliente recupera
lecturas tras un 401, pero no los POST de códigos. La UI conserva un formulario
aparentemente conectado y muestra «No autorizado» sin permitir reconectar.

## Criterios de aceptación

- Un 401 de POST /codes/:slug/request permite refrescar la sesión con cookies
  y repetir esa consulta una sola vez. Se verificó que requireAuth precede a la
  consulta/reserva de códigos en la fuente que coincide con producción.
- Solo se habilita esa excepción explícita para códigos; ventas y soporte no se
  reejecutan. Red incierta, 403, 429, 5xx o un resultado funcional fallido no se repiten.
- Si renovar falla o la segunda consulta vuelve a dar 401, se muestra login
  conservando ID, plataforma y acción elegida; el operador puede reconectar.
- Doble clic no dispara dos consultas ni dos envíos al chat.
- Las restricciones de entrega por plataforma permanecen vigentes.
- Tests con sesión vencida y pruebas UI con mocks, sin solicitar códigos reales.

Constitution Check: conector opcional existente, cookies HttpOnly sin copiar ni
guardar secretos, sin dependencias nuevas ni cambios del agente; reintento acotado
a rechazo anterior a efectos y verificación con caminos feliz/infeliz.

No se aumenta la duración del token, se elimina autenticación ni se cambian límites.
