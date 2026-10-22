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
for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  const pool = mysql.createPool({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    connectionLimit: 1,
    waitForConnections: true,
    connectTimeout: 8_000,
    timezone: "Z",
    charset: "utf8mb4",
  });

  try {
    await migrate(drizzle(pool), { migrationsFolder });
    console.log("[migrate] migraciones MariaDB aplicadas");
    await pool.end();
    process.exit(0);
  } catch (error) {
    await pool.end().catch(() => {});
    const code = error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "unknown";
    if (attempt === maxAttempts) {
      console.error(`[migrate] falló tras ${maxAttempts} intentos (${code})`);
      process.exit(1);
    }
    console.log(
      `[migrate] MariaDB no lista (${code}; intento ${attempt}/${maxAttempts}), reintento en 2s…`
    );
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
