import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";
import { mysqlConnectionOptions } from "./connection";
export { mysqlConnectionOptions } from "./connection";

/**
 * Toda conexión de la app usa un pool MariaDB/MySQL único por proceso.
 * `DATETIME` se interpreta y escribe en UTC para conservar el mismo contrato
 * temporal que tenían las columnas `timestamp without time zone` de Postgres.
 */
const globalForDb = globalThis as unknown as {
  __strbxMysql?: mysql.Pool;
  __strbxDrizzle?: ReturnType<typeof createDb>;
};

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
