import { describe, expect, it } from "vitest";
import { COMMERCIAL_STOCK_MAX_AGE_MS, resolveInventoryStock } from "@/lib/commercial-stock";

const now = Date.parse("2026-11-12T03:00:00Z");
const platforms = [
  { shortcut: "netflix", durationDays: 30, stockAvailable: false, priceCop: 15000 },
  { shortcut: "spotify", durationDays: 30, stockAvailable: true, priceCop: 10000 },
];
function snapshot(extra: Record<string, unknown> = {}) {
  return { version: 1, organizationId: "org_demo", verifiedAt: new Date(now).toISOString(), items: [
    { key: "netflix", platformId: 11, platformName: "Netflix", durationDays: 30, available: 1 },
    { key: "spotify", platformId: 35, platformName: "Spotify 1 Mes", durationDays: 30, available: 0 },
  ], ...extra };
}

describe("disponibilidad real para cotizar", () => {
  it("habilita inventario disponible aunque la casilla manual esté apagada y retira el agotado sin cambiar tarifas", () => {
    const result = resolveInventoryStock(platforms, "org_demo", snapshot(), now);
    expect(result[0]).toMatchObject({ stockAvailable: true, stockCount: 1, priceCop: 15000, stockSource: "inventory" });
    expect(result[1]).toMatchObject({ stockAvailable: false, stockCount: 0, priceCop: 10000 });
  });
  it("no reutiliza confirmaciones manuales si falta la lectura, caduca, pertenece a otro negocio o tiene fecha futura", () => {
    for (const input of [null, {}, snapshot({ organizationId: "org_otro" }),
      snapshot({ verifiedAt: new Date(now - COMMERCIAL_STOCK_MAX_AGE_MS - 1).toISOString() }),
      snapshot({ verifiedAt: new Date(now + 60000).toISOString() }), snapshot({ verifiedAt: "fecha inválida" })]) {
      expect(resolveInventoryStock(platforms, "org_demo", input, now).every((row) => !row.stockAvailable)).toBe(true);
    }
  });
  it("no presta stock a otro producto ni a otra duración y rechaza duplicados", () => {
    const input = snapshot();
    expect(resolveInventoryStock([{ ...platforms[0]!, durationDays: 90 }], "org_demo", input, now)[0]?.stockAvailable).toBe(false);
    expect(resolveInventoryStock([{ ...platforms[0]!, shortcut: "netflix_internacional" }], "org_demo", input, now)[0]?.stockAvailable).toBe(false);
    input.items.push({ ...input.items[0]! });
    expect(resolveInventoryStock(platforms, "org_demo", input, now).every((row) => !row.stockAvailable)).toBe(true);
  });
  it("retira la cotización cuando el siguiente snapshot confirma que se agotó", () => {
    const input = snapshot();
    expect(resolveInventoryStock(platforms, "org_demo", input, now)[0]?.stockAvailable).toBe(true);
    input.items[0]!.available = 0;
    expect(resolveInventoryStock(platforms, "org_demo", input, now)[0]?.stockAvailable).toBe(false);
  });
});
