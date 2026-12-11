import { describe, expect, it } from "vitest";
import { findRenewalOrder, type PastOrder } from "@/lib/renewal-intent";
import { motivoAtencionCuenta } from "@/server/bot/support-intent";

const now = "2026-11-19T23:00:00Z";
const prime: PastOrder = { platform: "Amazon Prime Video", orderCode: "ORD-PRIME", expiresOn: "2026-11-19", createdAt: new Date("2026-10-19T12:00:00Z") };
const netflix: PastOrder = { ...prime, platform: "Netflix", orderCode: "ORD-NETFLIX" };

describe("renovaciones pendientes", () => {
  it("distingue una renovación explícita de soporte y de una compra nueva", () => {
    expect(motivoAtencionCuenta("Hola para renovar pantalla de OleadaTV")).toBe("renovacion");
    expect(motivoAtencionCuenta("Quiero renovar, pero no puedo entrar a Netflix")).toBe("soporte");
    expect(motivoAtencionCuenta("Me vendes una pantalla de Netflix por un mes")).toBeNull();
  });

  it("muestra el pedido anterior solo cuando hay una coincidencia clara", () => {
    expect(findRenewalOrder("Renovar Prime", now, [netflix, prime])).toEqual({
      platform: prime.platform, orderCode: prime.orderCode, expiresOn: prime.expiresOn,
    });
    expect(findRenewalOrder("Renovar Prime", now, [prime, { ...prime, orderCode: "ORD-OTRA" }])).toBeNull();
    expect(findRenewalOrder("Renovar cuenta de otroservicio", now, [netflix])).toBeNull();
    expect(findRenewalOrder("Quiero renovar", now, [netflix, prime])).toBeNull();
  });
});
