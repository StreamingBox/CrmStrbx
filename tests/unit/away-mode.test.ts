import { describe, expect, it } from "vitest";
import { AWAY_MESSAGE, awayAllowsReply, canSendAway, commercialBlockedByAway, DEFAULT_AWAY_SETTINGS, type AwayContext, type AwaySettings } from "@/lib/away-mode";

const now = new Date("2026-11-05T22:00:00Z");
const active: AwaySettings = { enabled: true, activationId: "away_test", activatedAt: new Date(now.getTime() - 60_000), resumedAt: null };
const context: AwayContext = { channel: "whatsapp", isGroup: false, isTest: false, isReseller: false, personal: false, aiPaused: false,
  lineId: "wa_original", inboundId: "msg_live", direction: "in", timestamp: now };
describe("modo No disponible", () => {
  it("permite retomar un pendiente solo después del regreso y por decisión explícita", () => {
    const returned = { ...active, enabled: false, resumedAt: now };
    const old = new Date(now.getTime() - 3600_000);
    expect(commercialBlockedByAway(returned, old)).toBe(true);
    expect(commercialBlockedByAway(returned, old, new Date(now.getTime() + 1000))).toBe(false);
    expect(commercialBlockedByAway(active, old, new Date(now.getTime() + 1000))).toBe(true);
    expect(commercialBlockedByAway(returned, old, old)).toBe(true);
  });
  it("usa el texto pedido y no inventa horas de atención", () => {
    expect(AWAY_MESSAGE).toBe("En este momento no estamos disponibles. Revisa nuestro horario de atención; una vez estemos conectados te responderemos.");
  });
  it("permite un aviso por un entrante individual durante la activación", () => expect(canSendAway(active, context, now)).toBe(true));
  it.each([{ isGroup: true }, { isTest: true }, { isReseller: true }, { personal: true }, { aiPaused: true }, { channel: "instagram" }, { direction: "out" }])("respeta exclusiones %j", (patch) => {
    expect(canSendAway(active, { ...context, ...patch }, now)).toBe(false);
  });
  it("no depende de las pausas comerciales de soporte/handoff", () => {
    // Las pausas de conversación no forman parte del permiso de un aviso del dueño.
    expect(canSendAway(active, { ...context }, now)).toBe(true);
  });
  it("desactivado, sin activación o sin contexto no envía", () => {
    expect(canSendAway(DEFAULT_AWAY_SETTINGS, context, now)).toBe(false);
    expect(canSendAway({ ...active, activationId: null }, context, now)).toBe(false);
    expect(canSendAway(active, null, now)).toBe(false);
  });
  it("no responde historial anterior a la activación ni mensajes caducados", () => {
    expect(canSendAway(active, { ...context, timestamp: new Date(now.getTime() - 120_000) }, now)).toBe(false);
    expect(canSendAway({ ...active, activatedAt: new Date(now.getTime() - 3600_000) }, { ...context, timestamp: new Date(now.getTime() - 16 * 60_000) }, now)).toBe(false);
    expect(canSendAway(active, { ...context, timestamp: new Date(now.getTime() + 120_000) }, now)).toBe(false);
  });
  it("bloquea la atención comercial activa y los turnos anteriores al regreso", () => {
    expect(commercialBlockedByAway(active, now)).toBe(true);
    expect(commercialBlockedByAway(DEFAULT_AWAY_SETTINGS, null)).toBe(false);
    const returned = { ...active, enabled: false, resumedAt: now };
    expect(commercialBlockedByAway(returned, null)).toBe(true);
    expect(commercialBlockedByAway(returned, now)).toBe(true);
    expect(commercialBlockedByAway(returned, new Date(now.getTime() + 1000))).toBe(false);
  });
  it("solo el aviso de la activación vigente puede saltar la pausa comercial", () => {
    expect(awayAllowsReply(active, now)).toBe(false);
    expect(awayAllowsReply(active, now, "away_test")).toBe(true);
    expect(awayAllowsReply(active, now, "away_old")).toBe(false);
    expect(awayAllowsReply({ ...active, enabled: false }, now, "away_test")).toBe(false);
    expect(awayAllowsReply(DEFAULT_AWAY_SETTINGS, now)).toBe(true);
  });
});
