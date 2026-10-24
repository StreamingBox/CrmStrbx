import { readFileSync } from "node:fs";
import { defineConfig } from "drizzle-kit";
import { mysqlConnectionOptions } from "./src/lib/db/connection";

// drizzle-kit corre fuera de Next: carga .env manualmente si hace falta.
function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = readFileSync(".env", "utf8");
    const line = env
      .split(/\r?\n/)
      .find((l) => l.startsWith("DATABASE_URL="));
    if (line) return line.slice("DATABASE_URL=".length).trim().replace(/^(['"])(.*)\1$/, "$2");
  } catch {
    // sin .env: se devolverá vacío y drizzle-kit dará un error claro
  }
  return "";
}

const databaseUrl = loadDatabaseUrl();
const connection = databaseUrl ? mysqlConnectionOptions(databaseUrl) : null;
export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle/mysql",
  dialect: "mysql",
  dbCredentials: connection ? {
    host: connection.host!, port: connection.port,
    user: connection.user, password: connection.password, database: connection.database!,
    ssl: connection.ssl,
  } : { url: "" },
});
