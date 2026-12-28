# Modelo de datos: `invitation.createdAt`

Se agrega `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` a la tabla
`invitation` y la propiedad Drizzle `createdAt` equivalente. MariaDB asigna una
fecha a las filas existentes al aplicar la columna y a las nuevas invitaciones
al insertarlas. No cambian claves, relaciones ni datos de otras tablas.
