/**
 * Aplica migraciones MariaDB al arrancar el contenedor, antes de Next.js.
 * No imprime la URL de conexión ni datos de error que pudieran incluirla.
 */
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mysqlConnectionOptions } from "../src/lib/db/connection.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("[migrate] DATABASE_URL no está definida");
  process.exit(1);
}

const url = new URL(connectionString);
if (url.protocol !== "mysql:" && url.protocol !== "mariadb:") {
  console.error("[migrate] DATABASE_URL debe usar mysql:// o mariadb://");
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [
  path.join(here, "drizzle", "mysql"), // bundled in the production image
  path.join(here, "..", "drizzle", "mysql"), // run from scripts/ locally
];
const migrationsFolder = process.env.MIGRATIONS_DIR ?? candidates.find((folder) =>
  existsSync(path.join(folder, "meta", "_journal.json"))
);
if (!migrationsFolder) {
  console.error("[migrate] no se encontró el journal de migraciones MariaDB");
  process.exit(1);
}

const maxAttempts = 15;
const connectionOptions = mysqlConnectionOptions(connectionString, 1);
for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  const pool = mysql.createPool({
    ...connectionOptions,
    connectTimeout: 8_000,
  });

  try {
    await migrate(drizzle(pool), { migrationsFolder });
    console.log("[migrate] migraciones MariaDB aplicadas");
    await pool.end();
    process.exit(0);
  } catch (error) {
    await pool.end().catch(() => {});
    const errorRecord = error && typeof error === "object" ? error : {};
    const cause = errorRecord.cause && typeof errorRecord.cause === "object"
      ? errorRecord.cause
      : {};
    const code = errorRecord.code ?? cause.code;
    const kind = typeof errorRecord.name === "string" ? errorRecord.name : "unknown";
    const detail = code == null ? kind : `${kind}/${String(code)}`;
    if (attempt === maxAttempts) {
      console.error(`[migrate] falló tras ${maxAttempts} intentos (${detail})`);
      process.exit(1);
    }
    console.log(
      `[migrate] no se pudo aplicar el esquema (${detail}; intento ${attempt}/${maxAttempts}), reintento en 2s…`
    );
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
