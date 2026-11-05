# Disponibilidad compacta en el lateral

Fecha: 2026-11-05. Carril ligero: presentación, sin cambios de datos ni reglas.

El control fijo superior ocupa demasiado espacio. El dueño solicita un botón
integrado en la barra lateral, también cuando solo muestra iconos.

- Se retira por completo la franja superior de disponibilidad.
- Un botón con icono y estado queda debajo de la marca y el control de contraer.
- Contraído conserva el icono y su indicador; expandido muestra el estado.
- Al pulsarlo abre un panel pequeño con el aviso y la acción para activar/desactivar.
  Cerrado no ocupa espacio sobre la conversación.
- Escape, botón de cierre y pulsación fuera cierran el panel. Foco accesible y
  retorno al botón. Se adapta al ancho del móvil.
- Mantiene la consulta/persistencia, autorización, protección de doble clic y errores
  existentes. No activa ni desactiva por mover el control o al desplegar.

Constitution Check: no migraciones, contratos, dependencias ni cambios al agente.
Verificación visual de lateral contraído/expandido y móvil; tipos, lint y build.
