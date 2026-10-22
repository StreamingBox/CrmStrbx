import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

/**
 * Toda conexión de la app usa un pool MariaDB/MySQL único por proceso.
 * `DATETIME` se interpreta y escribe en UTC para conservar el mismo contrato
 * temporal que tenían las columnas `timestamp without time zone` de Postgres.
 */
const globalForDb = globalThis as unknown as {
  __strbxMysql?: mysql.Pool;
  __strbxDrizzle?: ReturnType<typeof createDb>;
};

export function mysqlConnectionOptions(databaseUrl: string, connectionLimit = 10): mysql.PoolOptions {
  const url = new URL(databaseUrl);
  if (url.protocol !== "mysql:" && url.protocol !== "mariadb:") {
    throw new Error("DATABASE_URL debe usar mysql:// o mariadb://");
  }

  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    connectionLimit,
    waitForConnections: true,
    timezone: "Z",
    charset: "utf8mb4",
    enableKeepAlive: true,
  };
}

function createClient() {
  return mysql.createPool(mysqlConnectionOptions(getEnv().DATABASE_URL));
}

export function getSql() {
  if (!globalForDb.__strbxMysql) globalForDb.__strbxMysql = createClient();
  return globalForDb.__strbxMysql;
}

function createDb() {
  return drizzle(getSql(), { schema, mode: "default" });
}

export function getDb() {
  return (globalForDb.__strbxDrizzle ??= createDb());
}

export { schema };
