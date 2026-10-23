# Sonido para mensajes nuevos

> Documentación escrita después de implementar la corrección del sonido y su
> control visible; registra el comportamiento actual, no es diseño previo.

## Comportamiento

- Cuando llega un mensaje entrante a un chat individual, la Bandeja reproduce
  un aviso breve aunque el usuario esté viendo otra conversación.
- Los grupos no reproducen aviso.
- La primera interacción del usuario habilita audio en el navegador. El botón
  de campana de la Bandeja permite activar y probar el sonido explícitamente.
- El evento de recepción debe incluir la marca `isGroup` para que el cliente
  pueda distinguir grupos de chats individuales.

## Fuera de alcance

- No se reproducen sonidos para mensajes salientes ni para actividad de grupos.
- No se añade una preferencia persistente de volumen o silencio.
