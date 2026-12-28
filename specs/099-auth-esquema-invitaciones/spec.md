# Compatibilidad del esquema Better Auth para invitaciones

## Problema

Better Auth 1.7.32 valida al atender solicitudes que el esquema Drizzle incluya
las columnas de sus tablas. El esquema `invitation` del CRM no declara
`createdAt`; esa validación está devolviendo un error 500 incluso al iniciar
sesión con un usuario existente.

## Comportamiento observable

- Un usuario existente puede iniciar sesión con sus credenciales válidas.
- `invitation` declara y persiste `createdAt`, compatible con Better Auth.
- La actualización agrega el campo con valor predeterminado; conserva usuarios,
  sesiones, invitaciones y contraseñas existentes.
- Las invitaciones existentes reciben una fecha válida y las nuevas guardan su
  fecha de creación automáticamente.

## Criterios de aceptación

1. Better Auth no rechaza el esquema Drizzle por `invitation.createdAt`.
2. La migración agrega `created_at` sin eliminar ni reescribir otras columnas.
3. El login de un usuario existente puede crear y leer su sesión.
4. La tabla de invitaciones mantiene su comportamiento de alta y consulta.

## Fuera de alcance

No se cambian credenciales, políticas de acceso, cookies, contraseñas ni datos de
usuarios. No se desactiva la validación de esquema de Better Auth.
