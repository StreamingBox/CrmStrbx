# Plan — 064 Meta Muse Spark

## Revisión constitucional

- **Aislamiento:** la credencial sigue guardándose con la organización activa; no se introduce estado global.
- **Soberanía:** la clave se conserva cifrada en el flujo de credenciales existente y nunca se expone a la UI.
- **Aislamiento de integración:** Meta Model API usa el adaptador existente de Chat Completions; no se crean llamadas al proveedor dentro del dominio.
- **Complejidad:** no se agrega una dependencia, tabla ni migración. Se agrega un ID de proveedor y un preset fijo.
- **Compatibilidad:** al cambiar de base URL, no se permite reutilizar accidentalmente la llave previa; la nueva configuración requiere su propia llave.

## Diseño

1. Añadir `meta_muse_spark` a `AI_PROVIDERS`, al catálogo de presets y a la unión de valores de `ai_credentials.provider`.
2. Fijar el endpoint `https://api.meta.ai/v1` y sugerir el modelo `muse-spark-1.3`; el adaptador existente se ocupa de `/chat/completions` y `/models`.
3. Agregar la guía y enlaces oficiales para crear una clave de Meta Model API.
4. Asegurar que las llamadas de prueba, listado de modelos y guardado solo usen la credencial guardada si su API root coincide con la seleccionada.
5. No activar ni modificar las credenciales actuales; el usuario selecciona Meta, ingresa su clave, prueba y guarda cuando lo decida.

## Modelo de datos

La columna `ai_credentials.provider` ya es `varchar(191)` en MariaDB. La lista de valores de Drizzle solo restringe el tipo de TypeScript; agregar el ID no requiere DDL ni migración. Se conserva el mismo formato y cifrado de fila.

## Puerta de calidad y publicación

- Typecheck, lint y build; CI completo en el PR.
- Comprobar que el artefacto desplegado ofrece el preset y mantiene sin cambios la credencial activa antes de que el usuario configure Meta.
- No es posible validar una generación real de Muse Spark sin una API key suministrada por el dueño; el botón «Probar conexión» permite esa verificación desde Ajustes → IA.
