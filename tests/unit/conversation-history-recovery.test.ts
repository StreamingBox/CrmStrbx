import { afterEach, describe, expect, it, vi } from "vitest";
import { recoverConversationHistory, readWhatsappHistorySnapshot } from "@/server/whatsapp-web/conversation-history";
import { hasVisibleMessageContent, isWhatsappSystemNotice, whatsappHistoryNotice } from "@/lib/whatsapp-history";

afterEach(() => vi.unstubAllGlobals());

describe("historial QR entregado por etapas", () => {
  function fixture() {
    let time = 0;
    return { now: () => time, sleep: async (milliseconds: number) => { time += milliseconds; },
      key: (message: { id: string }) => message.id, limit: 500 };
  }
  const message = (id: string) => ({ id, type: "chat" });

  it("relee después de pedir historial e incorpora entregas tardías sin duplicar", async () => {
    let samples = 0;
    const request = vi.fn().mockResolvedValue(true);
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), request,
      load: async () => ++samples < 4 ? [message("recent")] : [message("old"), message("recent"), message("new")],
      inspect: async () => ({ transferComplete: true, transferType: samples < 4 ? 0 : 1 }),
    });
    expect(result.messages.map((row) => row.id)).toEqual(["recent", "old", "new"]);
    expect(result.historyState).toBe("complete");
    expect(request).toHaveBeenCalledOnce();
    expect(samples).toBe(4);
  });
  it("una negativa con transferencia incompleta informa parcial, sin inventar otra solicitud", async () => {
    const request = vi.fn().mockResolvedValue(false);
    const load = vi.fn().mockResolvedValue([message("one"), { id: "system", type: "notification_template" }]);
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), request, load,
      inspect: async () => ({ transferComplete: false, transferType: null }),
    });
    expect(result.messages).toEqual([message("one")]);
    expect(result.historyState).toBe("partial");
    expect(result.historyRequested).toBe(false);
    expect(request).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledWith(true);
    expect(load).toHaveBeenCalledWith(false);
  });
  it("una petición aceptada que no termina mantiene resultados y queda pendiente", async () => {
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), waitMs: 3000,
      request: async () => true, load: async () => [message("cached")],
      inspect: async () => ({ transferComplete: false, transferType: 0 }),
    });
    expect(result.messages).toEqual([message("cached")]);
    expect(result.historyState).toBe("pending");
  });
  it("un fallo al pedir anteriores conserva los mensajes locales", async () => {
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), request: async () => false,
      load: async (cachedOnly) => { if (!cachedOnly) throw new Error("timeout"); return [message("cached")]; },
      inspect: async () => ({ transferComplete: false, transferType: null }),
    });
    expect(result.messages).toEqual([message("cached")]);
    expect(result.historyState).toBe("pending");
  });
  it("el límite de una revisión no se confunde con historial completo", async () => {
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), limit: 2,
      request: async () => false, load: async () => [message("a"), message("b")],
      inspect: async () => ({ transferComplete: true, transferType: 1 }),
    });
    expect(result.historyState).toBe("limited");
  });
  it("una lectura lenta que agotó la ventana no inicia otro intento", async () => {
    let elapsed = 0;
    const load = vi.fn(async (cachedOnly: boolean) => { if (!cachedOnly) elapsed += 5000; return [message("a")]; });
    const sleep = vi.fn();
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(),
      now: () => elapsed, sleep, load, request: async () => false,
      inspect: async () => ({ transferComplete: false, transferType: null }),
    });
    expect(result.historyState).toBe("partial");
    expect(load).toHaveBeenCalledTimes(2);
    expect(sleep).not.toHaveBeenCalled();
  });
  it.each([0, 2, 4, 5])("el estado %i no confirma que se haya transferido todo", async (transferType) => {
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), request: async () => false,
      load: async () => [message("a")], inspect: async () => ({ transferComplete: true, transferType }),
    });
    expect(result.historyState).toBe("partial");
  });
  it("una sesión sin introspección no afirma integridad", async () => {
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), request: async () => false,
      load: async () => [message("a")], inspect: async () => { throw new Error("incompatible"); },
    });
    expect(result.historyState).toBe("unknown");
  });
  it("un bloque terminado con enum desconocido no confirma el archivo completo", async () => {
    const result = await recoverConversationHistory<ReturnType<typeof message>>({ ...fixture(), request: async () => false,
      load: async () => [message("a")], inspect: async () => ({ transferComplete: true, transferType: null }),
    });
    expect(result.historyState).toBe("unknown");
  });
  it("lee solo el modelo pedido y no escribe preferencias del proveedor", () => {
    const get = vi.fn().mockReturnValue({ endOfHistoryTransfer: false });
    vi.stubGlobal("require", (name: string) => name === "WAWebWidFactory"
      ? { createWid: (id: string) => id } : { Chat: { get } });
    expect(readWhatsappHistorySnapshot("fixture@lid")).toEqual({ transferComplete: false, transferType: null });
    expect(get).toHaveBeenCalledWith("fixture@lid");
  });
});

describe("avisos y burbujas de historial", () => {
  it("diferencia estados sin afirmar que todo se recuperó", () => {
    expect(whatsappHistoryNotice(3, "partial")).toContain("Historial parcial");
    expect(whatsappHistoryNotice(3, "pending")).toContain("aún está entregando");
    expect(whatsappHistoryNotice(500, "limited")).toContain("límite");
    expect(whatsappHistoryNotice(3, "unknown")).toContain("no permite confirmar");
    expect(whatsappHistoryNotice(3, "complete")).toBe("Chat actualizado: 3 mensajes revisados.");
  });
  it("filtra avisos, conserva multimedia y no muestra texto vacío heredado", () => {
    expect(isWhatsappSystemNotice({ type: "notification_template" })).toBe(true);
    expect(isWhatsappSystemNotice({ type: "chat" })).toBe(false);
    expect(hasVisibleMessageContent({ type: "text", text: null })).toBe(false);
    expect(hasVisibleMessageContent({ type: "text", text: "  " })).toBe(false);
    expect(hasVisibleMessageContent({ type: "text", text: null, media: { kind: "sticker" } })).toBe(true);
    expect(hasVisibleMessageContent({ type: "text", text: null, error: "Error" })).toBe(true);
    expect(hasVisibleMessageContent({ type: "text", text: null, replyToText: "Cita" })).toBe(true);
    expect(hasVisibleMessageContent({ type: "text", text: "Hola" })).toBe(true);
  });
});
