import { describe, expect, it } from "vitest";
import { deliveredOrderReference, deliveredProfileNumber, verifiedDeliverySchema } from "@/server/streaming-box-sales/delivered-reference";

const delivery = [
  "📋 Orden: RENO-TEST1234-ABCDEF",
  "📦 Pedido múltiple (1 items)",
  "",
  "🆔 ID: 1234 | 📺 Crunchyroll",
  "📅 Expira: 2026-12-20",
].join("\n");

describe("referencia de entrega histórica", () => {
  it("reconoce el pedido y la suscripción de una entrega individual", () => {
    expect(deliveredOrderReference(delivery)).toEqual({
      orderCode: "RENO-TEST1234-ABCDEF", subscriptionId: 1234,
    });
  });
  it("rechaza entregas incompletas o con varios productos", () => {
    expect(deliveredOrderReference(delivery.replace("(1 items)", "(2 items)"))).toBeNull();
    expect(deliveredOrderReference(delivery + "\n ID: 1235 | Netflix")).toBeNull();
    expect(deliveredOrderReference("ID: 1234 | Crunchyroll")).toBeNull();
    expect(deliveredOrderReference(null)).toBeNull();
  });
  it("muestra el perfil solo para una entrega identificable", () => {
    expect(deliveredProfileNumber(delivery + "\n👤 Perfil: 4")).toBe(4);
    expect(deliveredProfileNumber("Perfil: 4")).toBeNull();
  });
  it("exige identificadores y fechas del proveedor", () => {
    expect(verifiedDeliverySchema.safeParse({ orderId: 1234 }).success).toBe(false);
  });
});
