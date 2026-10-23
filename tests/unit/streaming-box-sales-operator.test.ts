import { describe, expect, it } from "vitest";
import { isAuthorizedSalesOperator } from "@/lib/streaming-box-sales/operator";

describe("operador autorizado para ventas desde el chat", () => {
  it("acepta solo el correo de operación con rol admin", () => {
    expect(isAuthorizedSalesOperator({ email: "cuentastrbx@gmail.com", role: "admin" })).toBe(true);
    expect(isAuthorizedSalesOperator({ email: "CUENTASTRBX@GMAIL.COM", role: "admin" })).toBe(true);
  });

  it("rechaza otras cuentas y roles", () => {
    expect(isAuthorizedSalesOperator({ email: "otra@example.com", role: "admin" })).toBe(false);
    expect(isAuthorizedSalesOperator({ email: "cuentastrbx@gmail.com", role: "member" })).toBe(false);
  });
});
