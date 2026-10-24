/** Opciones compartidas por runtime, doctor, migraciones y herramientas. */
export function mysqlConnectionOptions(databaseUrl: string, connectionLimit = 10) {
  let url: URL;
  try { url = new URL(databaseUrl); } catch { throw new Error("DATABASE_URL no es una URL válida"); }
  if (url.protocol !== "mysql:" && url.protocol !== "mariadb:") {
    throw new Error("DATABASE_URL debe usar mysql:// o mariadb://");
  }
  const sslMode = url.searchParams.get("ssl-mode");
  if (sslMode && sslMode !== "VERIFY_IDENTITY") throw new Error("El modo TLS admitido es ssl-mode=VERIFY_IDENTITY");
  return {
    host: url.hostname, port: Number(url.port || 3306),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    connectionLimit, waitForConnections: true, timezone: "Z", charset: "utf8mb4", enableKeepAlive: true,
    ...(sslMode === "VERIFY_IDENTITY" ? { ssl: { rejectUnauthorized: true, verifyIdentity: true } } : {}),
  };
}
