import { describe, expect, it } from "vitest";
import { filterConversationsByInboundDate, inboxDateBounds, todayInInbox } from "@/lib/inbox-date-filter";

describe("fecha de los entrantes de la bandeja", () => {
  it("usa el día de Colombia y excluye la medianoche siguiente", () => {
    const bounds = inboxDateBounds("2026-11-02");
    expect(bounds?.start.toISOString()).toBe("2026-11-02T05:00:00.000Z");
    expect(bounds?.end.toISOString()).toBe("2026-11-03T05:00:00.000Z");
    expect(todayInInbox(new Date("2026-11-03T04:59:59Z"))).toBe("2026-11-02");
    expect(todayInInbox(new Date("2026-11-03T05:00:00Z"))).toBe("2026-11-03");
  });
  it.each(["", "2026-02-30", "2026-13-01", "02/11/2026", "2026-11-02T00:00:00Z"])("rechaza fechas imposibles o que no son civiles: %s", (date) => {
    expect(inboxDateBounds(date)).toBeNull();
  });
  const conversations = [
    { id: "historial", contact: { isGroup: false }, lastInboundAt: "2026-11-03T18:00:00Z" },
    { id: "nuevo", contact: { isGroup: false }, lastInboundAt: "2026-11-02T05:00:00Z" },
    { id: "solo-saliente", contact: { isGroup: false }, lastInboundAt: "2026-11-01T19:00:00Z" },
    { id: "medianoche-siguiente", contact: { isGroup: false }, lastInboundAt: "2026-11-03T05:00:00Z" },
    { id: "grupo", contact: { isGroup: true }, lastInboundAt: "2026-11-02T20:00:00Z" },
  ];
  it("conserva chats del historial aunque hayan recibido mensajes en días posteriores y añade entrantes en vivo", () => {
    expect(filterConversationsByInboundDate(conversations, "2026-11-02", ["historial", "grupo"]).map((item) => item.id))
      .toEqual(["historial", "nuevo"]);
  });
  it("quitar la fecha restaura la lista completa y los filtros normales pueden volver a mostrar grupos", () => {
    expect(filterConversationsByInboundDate(conversations, null, ["historial"])).toBe(conversations);
  });
});
