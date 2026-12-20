import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

const databaseUrl = process.env.CRM_SALES_IDEMPOTENCY_TEST_DATABASE_URL;
if (!databaseUrl) {
  console.log("Omitido: define CRM_SALES_IDEMPOTENCY_TEST_DATABASE_URL con una base desechable.");
  process.exit(0);
}

const parsed = new URL(databaseUrl);
const requestedDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
assert.match(requestedDatabase, /test|integration/i, "La URL debe apuntar a una base de pruebas.");
parsed.pathname = "/";
const admin = mysql.createPool(parsed.toString());
const database = "crm_sales_idempotency_test_" + process.pid + "_" + crypto.randomBytes(4).toString("hex");
const quote = String.fromCharCode(96);
assert.match(database, /^[a-z0-9_]+$/);
await admin.query("CREATE DATABASE " + quote + database + quote + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
const scopedUrl = new URL(databaseUrl);
scopedUrl.pathname = "/" + database;
const pool = mysql.createPool(scopedUrl.toString(), { connectionLimit: 4 });

try {
  const utf8 = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
  await pool.query("CREATE TABLE organization (id varchar(191) NOT NULL PRIMARY KEY) " + utf8);
  await pool.query("CREATE TABLE " + quote + "user" + quote + " (id varchar(191) NOT NULL PRIMARY KEY) " + utf8);
  await pool.query("CREATE TABLE conversation (id varchar(191) NOT NULL PRIMARY KEY) " + utf8);
  await pool.query("CREATE TABLE message (id varchar(191) NOT NULL PRIMARY KEY, organization_id varchar(191) NOT NULL) " + utf8);
  const filename = fileURLToPath(new URL("../drizzle/mysql/0027_same_vapor.sql", import.meta.url));
  const migration = await fs.readFile(filename, "utf8");
  for (const statement of migration.split(/--> statement-breakpoint/).map((part) => part.trim()).filter(Boolean)) {
    await pool.query(statement);
  }

  await pool.query("INSERT INTO organization (id) VALUES ('org_test'), ('org_other')");
  await pool.query("INSERT INTO " + quote + "user" + quote + " (id) VALUES ('user_test')");
  const makeOperation = (id, organizationId, idempotencyKey) => [
    id, organizationId, "user_test", null, "sale", idempotencyKey, "a".repeat(64),
    JSON.stringify({ type: "sale" }), "requested", new Date(Date.now() + 86400000),
  ];
  const insertOperation = "INSERT INTO streaming_box_sales_operation " +
    "(id, organization_id, actor_user_id, conversation_id, operation_type, idempotency_key, " +
    "request_hash, request_json, status, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";

  const key = "crm-sale:" + crypto.randomUUID();
  const owner = await pool.getConnection();
  const duplicate = await pool.getConnection();
  try {
    await owner.beginTransaction();
    await owner.query(insertOperation, makeOperation("operation_one", "org_test", key));
    let duplicateSettled = false;
    const competingInsert = duplicate.query(insertOperation, makeOperation("operation_two", "org_test", key))
      .then(() => ({ inserted: true }), (error) => ({ error }))
      .finally(() => { duplicateSettled = true; });

    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(duplicateSettled, false, "la clave única debe serializar la reserva concurrente");
    await owner.commit();
    const competingResult = await competingInsert;
    assert.equal(competingResult.error?.code, "ER_DUP_ENTRY");

    await duplicate.query(insertOperation, makeOperation("operation_other_org", "org_other", key));
  } finally {
    await owner.rollback().catch(() => {});
    await duplicate.rollback().catch(() => {});
    owner.release();
    duplicate.release();
  }

  await pool.query("INSERT INTO message (id, organization_id, sale_operation_id) VALUES ('message_one', 'org_test', 'operation_one')");
  await assert.rejects(
    pool.query("INSERT INTO message (id, organization_id, sale_operation_id) VALUES ('message_two', 'org_test', 'operation_one')"),
    (error) => error.code === "ER_DUP_ENTRY"
  );
  await pool.query(
    "INSERT INTO message (id, organization_id, sale_operation_id) VALUES " +
    "('message_null_one', 'org_test', NULL), ('message_null_two', 'org_test', NULL)"
  );

  console.log("MariaDB CRM: migración 0027, reserva concurrente, aislamiento por organización y correlación única verificados.");
} finally {
  await pool.end();
  await admin.query("DROP DATABASE " + quote + database + quote);
  await admin.end();
}
