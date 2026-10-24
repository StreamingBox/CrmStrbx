import { describe, expect, it } from "vitest";
import { mysqlConnectionOptions } from "@/lib/db/connection";
describe("TLS de base sin desactivar validaciones", () => {
  it("conserva compatibilidad con una base en red interna", () => {
    const options = mysqlConnectionOptions("mysql://fixture:fake@localhost/example");
    expect(options.ssl).toBeUndefined();
    expect(options.timezone).toBe("Z");
  });
  it("verifica identidad en producción y no admite una configuración degradada por error", () => {
    const options = mysqlConnectionOptions("mysql://fixture:fake@db.example/example?ssl-mode=VERIFY_IDENTITY");
    expect(options.ssl).toEqual({ rejectUnauthorized: true, verifyIdentity: true });
    expect(() => mysqlConnectionOptions("mysql://fixture:fake@db.example/example?ssl-mode=REQUIRED")).toThrow("VERIFY_IDENTITY");
  });
  it("una URL inválida no se repite en el error", () => {
    expect(() => mysqlConnectionOptions("secreto-invalido")).toThrow("DATABASE_URL no es una URL válida");
  });
});
