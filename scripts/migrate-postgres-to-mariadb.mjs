/**
 * Copia una instalación PostgreSQL ya existente a MariaDB sin generar dumps
 * en disco. DATABASE_URL apunta a MariaDB; LEGACY_DATABASE_URL a PostgreSQL.
 * Opcionalmente LEGACY_PG_TUNNEL_PORT reemplaza host/puerto para usar un túnel
 * SSH local hacia la base PostgreSQL.
 *
 * Guarda los mismos IDs y columnas compartidas. Se detiene si la base destino
 * ya tiene filas de negocio, o si encuentra tablas/columnas con datos que no
 * puede representar. No borra ni modifica la base de origen.
 */
import postgres from "postgres";
import mysql from "mysql2/promise";

const targetUrl = process.env.DATABASE_URL;
const sourceUrl = process.env.LEGACY_DATABASE_URL;
if (!targetUrl || !sourceUrl) {
  console.error("Define DATABASE_URL (MariaDB) y LEGACY_DATABASE_URL (PostgreSQL).");
  process.exit(2);
}

const target = new URL(targetUrl);
const source = new URL(sourceUrl);
if (!["mysql:", "mariadb:"].includes(target.protocol) || !["postgres:", "postgresql:"].includes(source.protocol)) {
  console.error("Los motores de DATABASE_URL y LEGACY_DATABASE_URL no coinciden con el esperado.");
  process.exit(2);
}
if (process.env.LEGACY_PG_TUNNEL_PORT) {
  source.hostname = "127.0.0.1";
  source.port = process.env.LEGACY_PG_TUNNEL_PORT;
}

const sourceDb = postgres(source.toString(), { max: 1, onnotice: () => {}, connection: { TimeZone: "UTC" } });
const targetDb = await mysql.createConnection({
  host: target.hostname,
  port: Number(target.port || 3306),
  user: decodeURIComponent(target.username),
  password: decodeURIComponent(target.password),
  database: decodeURIComponent(target.pathname.slice(1)),
  charset: "utf8mb4",
  timezone: "Z",
  connectTimeout: 10_000,
  multipleStatements: false,
});

const quoteMy = (name) => `\`${name.replaceAll("`", "``")}\``;
const isInternal = (name) => name === "__drizzle_migrations" || name.startsWith("_prisma_");
const safeCode = (error) => String(error?.code ?? error?.errno ?? "UNKNOWN");
let phase = "connect";
let tableInProgress = null;

try {
  const [targetDbName] = await targetDb.query("SELECT DATABASE() AS name");
  const schemaName = targetDbName[0]?.name;
  const sourceTables = await sourceDb`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name`;
  const [targetTables] = await targetDb.execute(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'",
    [schemaName]
  );
  const targetNames = new Set(targetTables.map((row) => row.table_name));
  const populatedSource = [];
  for (const { table_name: table } of sourceTables) {
    if (isInternal(table)) continue;
    phase = "source-count";
    tableInProgress = table;
    const [{ count }] = await sourceDb`SELECT count(*)::bigint AS count FROM ${sourceDb(table)}`;
    if (Number(count) > 0) populatedSource.push({ table, count: Number(count) });
  }

  const missing = populatedSource.filter(({ table }) => !targetNames.has(table));
  if (missing.length) {
    console.error(`Abortado: hay ${missing.length} tablas PostgreSQL con datos que no existen en MariaDB: ${missing.map((x) => x.table).join(", ")}`);
    process.exitCode = 1;
  } else {
    for (const table of targetNames) {
      if (isInternal(table)) continue;
      phase = "target-empty-check";
      tableInProgress = table;
      const [rows] = await targetDb.query(`SELECT COUNT(*) AS count FROM ${quoteMy(table)}`);
      if (Number(rows[0]?.count ?? 0) > 0) {
        console.error(`Abortado: la tabla destino ${table} ya contiene datos; no se sobrescribió nada.`);
        process.exitCode = 1;
        break;
      }
    }
  }
  if (process.exitCode) process.exit(1);

  const summaries = [];
  await targetDb.execute("SET FOREIGN_KEY_CHECKS = 0");
  await targetDb.beginTransaction();
  for (const { table, count } of populatedSource) {
    phase = "source-columns";
    tableInProgress = table;
    const sourceCols = await sourceDb`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${table}
      ORDER BY ordinal_position`;
    phase = "target-columns";
    const [targetCols] = await targetDb.execute(
      `SELECT column_name, data_type, is_nullable, column_default, extra, is_generated
       FROM information_schema.columns WHERE table_schema = ? AND table_name = ? ORDER BY ordinal_position`,
      [schemaName, table]
    );
    const sourceNames = new Set(sourceCols.map((column) => column.column_name));
    const targetWritable = targetCols.filter((column) =>
      column.is_generated !== "ALWAYS" && !String(column.extra ?? "").includes("GENERATED")
    );
    const columns = targetWritable.filter((column) => sourceNames.has(column.column_name));
    const missingRequired = targetWritable.filter((column) =>
      !sourceNames.has(column.column_name) &&
      column.is_nullable === "NO" &&
      column.column_default == null &&
      !String(column.extra ?? "").toLowerCase().includes("auto_increment")
    );
    if (missingRequired.length) {
      throw new Error(`MISSING_REQUIRED_COLUMNS:${table}:${missingRequired.map((c) => c.column_name).join(",")}`);
    }

    phase = "source-rows";
    const rows = await sourceDb`SELECT * FROM ${sourceDb(table)}`;
    if (rows.length !== count) throw new Error(`SOURCE_COUNT_CHANGED:${table}`);
    if (columns.length && rows.length) {
      const namesSql = columns.map((column) => quoteMy(column.column_name)).join(", ");
      const rowPlaceholder = `(${columns.map(() => "?").join(", ")})`;
      const chunkSize = 100;
      for (let offset = 0; offset < rows.length; offset += chunkSize) {
        phase = "target-insert";
        const batch = rows.slice(offset, offset + chunkSize);
        const values = batch.flatMap((row) => columns.map((column) => {
          const value = row[column.column_name];
          if (
            value != null &&
            typeof value === "object" &&
            !(value instanceof Date) &&
            !Buffer.isBuffer(value)
          ) {
            return JSON.stringify(value);
          }
          return value;
        }));
        await targetDb.query(
          `INSERT INTO ${quoteMy(table)} (${namesSql}) VALUES ${batch.map(() => rowPlaceholder).join(", ")}`,
          values
        );
      }
    }
    summaries.push({ table, rows: rows.length });
  }

  for (const { table, rows: expected } of summaries) {
    phase = "target-verify";
    tableInProgress = table;
    const [actualRows] = await targetDb.query(`SELECT COUNT(*) AS count FROM ${quoteMy(table)}`);
    if (Number(actualRows[0]?.count ?? 0) !== expected) throw new Error(`DESTINATION_COUNT_MISMATCH:${table}`);
  }
  await targetDb.commit();
  await targetDb.execute("SET FOREIGN_KEY_CHECKS = 1");
  console.log(`Migración verificada: ${summaries.length} tablas, ${summaries.reduce((sum, item) => sum + item.rows, 0)} filas.`);
  for (const item of summaries) console.log(`${item.table}: ${item.rows}`);
} catch (error) {
  await targetDb.rollback().catch(() => {});
  const errno = error && typeof error === "object" && "errno" in error ? String(error.errno) : "n/a";
  const sqlState = error && typeof error === "object" && "sqlState" in error ? String(error.sqlState) : "n/a";
  console.error(
    `Migración cancelada (${safeCode(error)}; errno=${errno}; SQLSTATE=${sqlState}; etapa=${phase}; tabla=${tableInProgress ?? "n/a"}). ` +
    "No se imprimieron credenciales ni contenido de filas."
  );
  process.exitCode = 1;
} finally {
  await Promise.allSettled([sourceDb.end(), targetDb.end()]);
}
