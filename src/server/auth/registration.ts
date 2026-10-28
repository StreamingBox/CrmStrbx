import { count } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * En producción, el registro público está siempre cerrado, incluso si queda
 * una variable ALLOW_SIGNUP antigua en el entorno. En desarrollo se permite
 * el primer usuario y existe el escape local para facilitar pruebas.
 * Las cuentas de equipo las crea el propietario (bypass interno del gate).
 */
export async function isPublicSignupAllowed(): Promise<boolean> {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.ALLOW_SIGNUP === "true") return true;
  const db = getDb();
  const rows = await db.select({ n: count() }).from(schema.organization);
  return (rows[0]?.n ?? 0) === 0;
}
