# 042 — Etiquetas de conversaciones

## Flujo de aceptación manual

1. Abrir una conversación y pulsar **Mostrar detalles**.
2. En **Etiquetas del chat**, crear `Pago pendiente` con un color elegido.
3. Confirmar que se marca en el panel y que aparece como distintivo en la fila
   de esa conversación.
4. Recargar la bandeja y confirmar que la asignación y el color siguen ahí.
5. Pulsar el distintivo dentro de Detalles para quitarlo; confirmar que
   desaparece también de la fila tras actualizar.
6. Crear `VIP` en otro chat y comprobar que `Pago pendiente` se puede reutilizar
   sin crear un duplicado.
7. Crear `pago   pendiente` y confirmar el mensaje de nombre duplicado.
8. En una segunda organización, confirmar que la etiqueta no aparece y que
   intentar asignar su ID devuelve `422` sin cambiar el chat.

## Estado de verificación

Los pasos visuales y de base de datos requieren una instancia local con
`DATABASE_URL` configurada. El entorno de trabajo no incluye `.env`; no se
ejecuta contra la base de producción ni se simula una escritura sin credenciales
de prueba.
