# Mejoras de atención aprobadas tras la revisión del 6 de noviembre

Carril completo: el diseño inicial era ligero, pero se eleva antes de implementar
porque evitar una pregunta obsoleta requiere un nuevo error 409 del contrato
del bot. El propietario solicita publicar las mejoras del informe
`docs/analisis-agente-2026-11-06.md`. No hay migraciones; la cola usa una API
interna autenticada. Plan y contrato se documentan en este directorio.

## Comportamiento y aceptación

- Una consulta por alternativas «aparte de Netflix y Disney» no cotiza esas
  plataformas. Sin catálogo aprobado de alternativas se entrega al dueño.
- Tras oferta/proceso, solicitudes explícitas de llave, giro, depósito o «pa el
  pago» usan `/pago` una vez y pasan al dueño. Negaciones, pagos ya hechos,
  contraseñas y soporte no disparan datos bancarios.
- «Dame un momento», «espera» y «ya vuelvo» guardan silencio sin cerrar el paso.
  Pedidos de pago, soporte o intervención humana prevalecen.
- La primera oferta incorpora saludo horario aunque el cliente haya enviado
  saludo y plataforma separados antes del despacho. Se evita preguntar por la
  plataforma si ya está en el turno. Marketplace usa el mismo saludo horario.
- Reactivación/renovación se entrega al dueño salvo compra nueva explícita.
- La bandeja incluye una cola compacta de pendientes, paginada, con motivo,
  fecha, tiempo de espera y acceso al chat. Incluye soportes y clientes que
  solo recibieron ausencia; excluye grupos, pruebas, revendedores, personales,
  agradecimientos aislados y casos ya contestados. No envía mensajes ni levanta
  pausas. La lectura es por organización y limita la ventana a los últimos 30 días.
- Se bloquean marcadores de anonimización, disparadores genéricos y propuestas
  de soporte/acceso en generación, aprobación y exportación al agente. Las dos
  propuestas inseguras del 5 de noviembre se rechazan, no se activan.
- Pruebas locales positivas y negativas, interfaz móvil/escritorio y verificación
  de versiones/guardas en producción sin mensajes reales ni evaluaciones pagadas.

## Límites

WhatsApp 4 continúa manual. No se reactivan conversaciones, envíos antiguos ni
soportes; no se inventan precios, catálogo, stock, tiempos ni diagnósticos.
ChatGPT sigue manual mientras no exista una respuesta rápida aprobada; solo
se añaden alias reconocibles para cuando exista. Las plantillas de soporte
siguen a cargo del operador. No se cambia el motor diario a leer el día actual.
