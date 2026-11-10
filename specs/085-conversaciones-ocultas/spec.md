# Conversaciones ocultas compartidas

> **Documentación posterior a la implementación (2026-11-09).** Se registra el
> comportamiento ya implementado para conservar sus criterios y límites. No se
> presenta como una especificación previa al código.

## Problema

La Bandeja puede acumular chats que el propietario no quiere ver en el trabajo
diario. Ocultarlos debe reducir el ruido sin borrar su historial de WhatsApp o
del CRM y sin dejar inaccesible la forma de recuperarlos.

## Comportamiento observable

1. Desde el menú contextual de una conversación se puede elegir **Ocultar
   conversación**.
2. Al ocultarla, desaparece de la Bandeja normal y de Pendientes para todos los
   usuarios de la organización. No se archiva en WhatsApp ni se bloquea al
   contacto.
3. **Ocultos** muestra las conversaciones ocultas y permite devolver cualquiera
   a la Bandeja. La operación no elimina ni modifica mensajes.
4. Una conversación oculta no aparece en la búsqueda normal de mensajes. La
   búsqueda dentro de **Ocultos** sí puede encontrarla.
5. El indicador de Atención humana es compacto y amarillo; su nombre se conserva
   para accesibilidad y como ayuda emergente.

## Criterios de aceptación

- El cambio de visibilidad queda persistido y lo ven igual todos los usuarios
  autenticados de la misma organización.
- Restaurar una conversación la hace aparecer otra vez en Bandeja y Pendientes
  según sus condiciones habituales.
- Ni ocultar ni restaurar envía mensajes, altera la etapa del pipeline, cambia
  la sesión de WhatsApp o elimina datos.
- Las consultas de Bandeja, búsqueda y Pendientes respetan el estado oculto.
- La acción está limitada a la organización autenticada.

## Decisiones y límites

- Se oculta la conversación completa del CRM; no se oculta solo un mensaje.
- El estado es compartido por la organización, a petición del propietario.
- Ocultar no equivale a archivar, bloquear, marcar atendido ni borrar.
- El historial se conserva y se puede restaurar desde **Ocultos**.
