import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { ingestInboundMessage, ingestManualOutboundMessage, restoreEmptyWhatsappWebMessageText } from "@/server/inbox/ingest";
import { publish } from "@/server/events/bus";
import { whatsappWebMessageText } from "@/server/whatsapp-web/content";

vi.mock("@/lib/db", async (original) => ({
  ...await original<typeof import("@/lib/db")>(), getDb: vi.fn(),
}));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe("contenido de WhatsApp Web", () => {
  it("rescata el aviso interactivo que llega sin body ni archivo", () => {
    expect(whatsappWebMessageText({ body: "", rawData: {
      caption: "*Tu IA aprendió cosas nuevas*\n\nSe añadieron nuevos conocimientos a partir de tus chats de empresa.",
    } })).toBe("*Tu IA aprendió cosas nuevas*\n\nSe añadieron nuevos conocimientos a partir de tus chats de empresa.");
    expect(whatsappWebMessageText({ body: "Texto visible", rawData: { caption: "Otro" } })).toBe("Texto visible");
    expect(whatsappWebMessageText({ body: "", rawData: { caption: { text: "Inválido" } } })).toBeNull();
  });

  it.each([null, "", "   \n\t"])("no crea chats ni avisos por texto vacío: %j", async (text) => {
    vi.mocked(getDb).mockImplementation(() => { throw new Error("No debe acceder a la BD"); });
    const input = { organizationId: "org_fixture", whatsappWebAccountId: "line_fixture",
      identity: { identity: "fixture@lid", phone: null, waUserId: null, profileName: null },
      waMessageId: "web:line_fixture:empty", type: "text", text, timestamp: "1794096000" };
    await ingestInboundMessage(input);
    await ingestManualOutboundMessage(input);
    expect(getDb).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it("la reparación se limita al registro vacío de la organización y solo actualiza vistas", async () => {
    const where = vi.fn().mockResolvedValue([{ affectedRows: 1 }]);
    const set = vi.fn().mockReturnValue({ where });
    const update = vi.fn().mockReturnValue({ set });
    const message = { id: "msg_fixture", conversationId: "cv_fixture", organizationId: "org_fixture",
      type: "text", text: "Contenido recuperado", createdAt: new Date(), waTimestamp: new Date() };
    const limit = vi.fn().mockResolvedValue([message]);
    const selectWhere = vi.fn().mockReturnValue({ limit });
    const db = { update, select: vi.fn().mockReturnValue({ from: vi.fn().mockReturnValue({ where: selectWhere }) }) };
    vi.mocked(getDb).mockReturnValue(db as unknown as ReturnType<typeof getDb>);
    expect(await restoreEmptyWhatsappWebMessageText({ organizationId: "org_fixture", waMessageId: "web:line:fixture",
      text: "Contenido recuperado" })).toBe(true);
    const compiled = new MySqlDialect().sqlToQuery(where.mock.calls[0]![0] as SQL);
    expect(compiled.params).toEqual(["org_fixture", "web:line:fixture", "text"]);
    expect(compiled.sql).toContain("nullif(trim(");
    expect(compiled.sql).toContain("`media_asset_id` is null");
    expect(set).toHaveBeenNthCalledWith(1, { text: "Contenido recuperado" });
    expect(set).toHaveBeenNthCalledWith(2, { updatedAt: expect.any(Date) });
    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledWith("org_fixture", expect.objectContaining({ type: "message.updated" }));
    expect(publish).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: "message.new" }));
    where.mockResolvedValue([{ affectedRows: 0 }]);
    vi.mocked(publish).mockClear();
    expect(await restoreEmptyWhatsappWebMessageText({ organizationId: "other_org", waMessageId: "web:line:fixture",
      text: "Otro texto" })).toBe(false);
    expect(publish).not.toHaveBeenCalled();
  });
});
