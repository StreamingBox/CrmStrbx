# Tareas — conversaciones ocultas compartidas

> **Registro posterior a la implementación (2026-11-09).** Estado reconstruido
> desde el diff y la validación local.

- [x] Definir visibilidad compartida, reversible y sin efectos en WhatsApp.
- [x] Añadir `hidden_at` al esquema y generar la migración.
- [x] Excluir ocultas de consultas normales, búsqueda normal y Pendientes.
- [x] Permitir consultar y restaurar conversaciones ocultas.
- [x] Añadir la acción contextual y sacar de la vista el chat recién ocultado.
- [x] Compactar el indicador de Atención humana.
- [x] Actualizar changelog y guía operativa.
- [x] Validar lint, tipos, compilación y formato del diff.
- [x] Publicar en Git y desplegar a producción; `/api/health` confirma `1.10.88`.
