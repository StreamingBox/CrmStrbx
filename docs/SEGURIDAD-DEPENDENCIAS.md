# Revisión de seguridad y dependencias — 1.11.32

## Alcance

Se revisaron dependencias npm de producción y desarrollo, `Cargo.lock` del
conector QR, imágenes base, GitHub Actions, autenticación y límites, aislamiento
por organización, cifrado, encabezados HTTP y configuración del proxy.
La auditoría no encontró secretos nuevos en el repositorio ni registro público
habilitado en producción.

## Cambios aplicados

- Actualización compatible de Next.js, React, Better Auth, mysql2, Drizzle,
  libphonenumber-js y dependencias de desarrollo.
- Overrides para `vite`, `glob`, `unzipper`, `basic-ftp` y
  `postcss-selector-parser` con versiones corregidas.
- Node 22.24.0 como imagen base y runtime de CI; Caddy 2.11.9 como imagen del
  proxy.
- Encabezados HTTP contra framing, MIME sniffing, filtración de referrer y
  objetos embebidos. HSTS se limita al dominio actual.
- Acciones de GitHub fijadas por SHA. El permiso `packages: write` solo existe
  en el job que publica tags.
- Dependabot semanal para npm, Cargo, acciones e imágenes; CI audita npm y
  Cargo. `serde_json` quedó en 1.0.157.

## Riesgos que aún reporta el auditor

`pnpm audit --prod` reporta tres advisories altos:

| Paquete | Estado |
|---|---|
| `extract-zip@2.0.1` — dos avisos de escritura/ruta en ZIP | No hay versión upstream corregida. `patches/extract-zip@2.0.1.patch` reemplaza la extracción por un rechazo explícito; npm audit no reconoce ese parche local. |
| `zod@3.25.76` vía `chromium-bidi` | El consumidor sigue usando Zod 3 y no hay versión upstream compatible corregida indicada por el aviso. No se fuerza Zod 4 sin validar compatibilidad. |

Los paquetes aparecen por la dependencia heredada `whatsapp-web.js` →
Puppeteer. La imagen de producción configura `PUPPETEER_SKIP_DOWNLOAD=true`
y ya no instala un navegador, pero el árbol de dependencias y el código
heredado continúan presentes. La retirada total queda pendiente de verificar
que ninguna instalación ni línea antigua dependa de ese transporte.

## Comprobaciones

La entrega debe pasar `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`,
`cargo audit --file deploy/vps/qr-piloto/Cargo.lock`,
`cargo test --locked --manifest-path deploy/vps/qr-piloto/Cargo.toml` y la
validación Compose. `pnpm audit --prod` debe seguir reportando los tres avisos
descritos arriba hasta que upstream publique correcciones o se retire el
transporte heredado.
