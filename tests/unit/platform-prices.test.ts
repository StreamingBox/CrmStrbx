import { describe, expect, it } from "vitest";
import { priceTemplate, quotePlatformCombo, renderPlatformReply, validPriceTemplate } from "@/lib/platform-prices";
import { resolveQuickReplyPrices } from "@/server/platform-prices/service";

describe("tarifas centrales", () => {
  it("suma ejemplos de combos de la misma forma que el agente", () => {
    expect(quotePlatformCombo([{ name: "Netflix", priceCop: 15000, durationDays: 30 }, { name: "Prime Video", priceCop: 9000, durationDays: 30 }]))
      .toBe("Netflix + Prime Video: $24.000 COP por 30 días.");
  });
  it("conserva condiciones aprobadas y cambia precio y duración desde el catálogo", () => {
    const template = priceTemplate("Claro que sí, tiene un valor de 15.000. 30 días con garantía.");
    expect(validPriceTemplate(template)).toBe(true);
    expect(renderPlatformReply(template, { name: "Netflix", priceCop: 18000, durationDays: 60 }))
      .toBe("Netflix: Claro que sí, tiene un valor de 18.000. 60 días con garantía.");
  });
  it("no convierte IDs ni datos de pago en precios y rechaza plantillas incompletas", () => {
    expect(priceTemplate("ID: 7378; Nequi: 3006952221")).toBe("ID: 7378; Nequi: 3006952221");
    expect(validPriceTemplate("Sin precio ni duración")).toBe(false);
    expect(validPriceTemplate("{{precio}} {{dias}} {{otra}}")).toBe(false);
  });
  it("renderiza una oferta sin inventar garantía", () => {
    expect(renderPlatformReply("{{plataforma}}: ${{precio}} COP por {{dias}} días.", { name: "Prime Video", priceCop: 9000, durationDays: 30 }))
      .toBe("Prime Video: $9.000 COP por 30 días.");
  });
  it("identifica ofertas de plataformas distintas aunque compartan tarifa", () => {
    const body = "Valor de {{precio}}, {{dias}} días.";
    expect(renderPlatformReply(body, { name: "Netflix", priceCop: 12000, durationDays: 30 }))
      .not.toBe(renderPlatformReply(body, { name: "Disney", priceCop: 12000, durationDays: 30 }));
  });
  it("resuelve respuestas y ejemplos con la misma tarifa y excluye productos desactivados", async () => {
    const platforms = [
      { id: "p1", name: "Netflix", shortcut: "netflix", aliases: ["netflix"], priceCop: 15000, durationDays: 30, enabled: true, stockAvailable: true },
      { id: "p2", name: "Prime Video", shortcut: "prime", aliases: ["prime"], priceCop: 9000, durationDays: 30, enabled: true, stockAvailable: true },
    ];
    const replies = [{ shortcut: "netflix", body: "{{plataforma}} por ${{precio}}, {{dias}} días." }, { shortcut: "prime", body: "{{plataforma}} por ${{precio}}, {{dias}} días." }, { shortcut: "combos", body: "Puedes mezclar las apps. {{combos}}" }];
    const first = await resolveQuickReplyPrices("org", replies, platforms);
    expect(first.find((reply) => reply.shortcut === "combos")?.body).toContain("Netflix + Prime Video: $24.000 COP por 30 días.");
    platforms[0]!.priceCop = 18000;
    const second = await resolveQuickReplyPrices("org", replies, platforms);
    expect(second.find((reply) => reply.shortcut === "netflix")?.body).toContain("18.000");
    expect(second.find((reply) => reply.shortcut === "combos")?.body).toContain("$27.000");
    platforms[1]!.enabled = false;
    const disabled = await resolveQuickReplyPrices("org", replies, platforms);
    expect(disabled.some((reply) => reply.shortcut === "prime")).toBe(false);
    expect(disabled.find((reply) => reply.shortcut === "combos")?.body).not.toContain("Prime");
    expect(replies[2]!.body).toBe("Puedes mezclar las apps. {{combos}}");
  });
});
