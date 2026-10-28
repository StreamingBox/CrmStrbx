# Guion E2E — US7: Multi-usuario mínimo

> El guion local corre contra pnpm dev. La regla del build de producción también
> rechaza el alta pública cuando ALLOW_SIGNUP=true.

1. **Registro en producción (FR-060)**: POST público a sign-up.
   ✅ 403 incluso si ALLOW_SIGNUP=true; /register muestra el aviso de cierre y
   la pantalla de login no ofrece crear cuentas.
2. **Bootstrap local**: en desarrollo, una base vacía permite crear el primer owner;
   ALLOW_SIGNUP=true puede usarse solo en desarrollo.
3. **Cuenta de equipo (FR-061)**: el owner crea una cuenta desde
   Configuración → Equipo (email + contraseña temporal mostrada una vez).
   ✅ El nuevo miembro puede iniciar sesión y ve la bandeja de la organización.
   ✅ Un miembro (no owner) NO puede crear cuentas (403).
4. **Rate limit (FR-062)**: >10 logins fallidos desde la misma IP en 10 min.
   ✅ 429 "Demasiados intentos".
