import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resumeConfiguredWhatsappWebAccounts, sendWhatsappWebText, startWhatsappWeb, whatsappWebEnabled, whatsappWebSnapshot } from "@/server/whatsapp-web/client";
import { requiresWhatsappSessionReview, isWhatsappWebAccountSuspended, isWhatsappWebAutomationPaused } from "@/server/whatsapp-web/suspension";

const state = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  clients: 0, options: {} as Record<string, unknown>,
  accounts: [{ id: "wa3", autoConnect: true }, { id: "wa2", autoConnect: true }] as Array<{
    id: string; autoConnect: boolean; connector?: "web" | "rust";
  }>,
  persist: vi.fn(), destroy: vi.fn(), send: vi.fn(), evaluate: vi.fn(),
  getState: vi.fn(),
  getChats: vi.fn(), retryStickers: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ WHATSAPP_TRANSPORT: "web", WHATSAPP_WEB_DATA_PATH: "/tmp/test-whatsapp" }) }));
vi.mock("@/server/whatsapp-web/accounts", () => ({
  listWhatsappWebAccounts: async () => state.accounts,
  getWhatsappWebAccount: async (_org: string, id: string) => state.accounts.find((account) => account.id === id),
  saveWhatsappWebAccountIdentity: async () => {}, setWhatsappWebAccountAutoConnect: state.persist,
}));
vi.mock("@/server/inbox/ingest", () => ({}));
vi.mock("@/server/whatsapp/stickers", () => ({ retryWhatsappStickers: state.retryStickers }));
vi.mock("whatsapp-web.js", () => ({
  LocalAuth: class {}, MessageMedia: class {},
  Client: class {
    info = { wid: { user: "573000000001" }, pushname: "Prueba" };
    pupPage = { evaluate: state.evaluate };
    constructor(options: Record<string, unknown>) { state.clients++; state.options = options; }
    on(event: string, handler: (...args: unknown[]) => unknown) { state.handlers.set(event, handler); }
    initialize() { return new Promise<void>(() => {}); }
    destroy = state.destroy;
    getState = state.getState;
    getChats = state.getChats;
    sendMessage = state.send;
  },
}));

beforeEach(() => {
  vi.useFakeTimers(); vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "wa3");
  vi.stubEnv("WHATSAPP_TRANSPORT", "web");
  vi.stubGlobal("__strbxWhatsappWeb", new Map());
  state.handlers.clear(); state.clients = 0;
  state.persist.mockReset().mockResolvedValue(null); state.destroy.mockReset().mockResolvedValue(undefined);
  state.send.mockReset(); state.evaluate.mockReset().mockResolvedValue(undefined);
  state.getState.mockReset().mockResolvedValue("CONNECTED");
  state.getChats.mockReset().mockResolvedValue([]); state.retryStickers.mockReset().mockResolvedValue(undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("suspensión operativa por línea QR", () => {
  it("apaga Chromium después de migrar las cuentas al conector Rust", async () => {
    vi.stubEnv("WHATSAPP_WEB_ENABLED", "off");
    expect(whatsappWebEnabled()).toBe(false);
    expect(whatsappWebSnapshot("wa2")).toMatchObject({ enabled: false, state: "disabled", qrDataUrl: null });
    await resumeConfiguredWhatsappWebAccounts("org");
    expect(state.clients).toBe(0);
  });

  it("no inicia Chromium para una cuenta asignada al conector sin navegador", async () => {
    const anteriores = state.accounts;
    state.accounts = [{ id: "wa-rust", autoConnect: true, connector: "rust" }];
    try {
      await resumeConfiguredWhatsappWebAccounts("org");
      await expect(startWhatsappWeb("org", "wa-rust")).rejects.toThrow("conector sin Chromium");
      expect(state.clients).toBe(0);
    } finally {
      state.accounts = anteriores;
    }
  });
  it("conecta en modo manual sin barrer chats, fotos ni stickers en segundo plano", async () => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa2");
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("ready")?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(whatsappWebSnapshot("wa2").state).toBe("ready");
    expect(state.getChats).not.toHaveBeenCalled();
    expect(state.retryStickers).not.toHaveBeenCalled();
  });
  it("la atención manual usa el User-Agent de escritorio de la librería y HTML actual", async () => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa2");
    await startWhatsappWeb("org", "wa2");
    expect(state.options.userAgent).toBeUndefined();
    expect(state.options.webVersionCache).toEqual({ type: "none" });
    expect(whatsappWebSnapshot("wa2")).toMatchObject({ enabled: true, manualOnly: true, state: "starting" });
  });
  it("la atención manual no conecta al arrancar aunque una preferencia antigua lo permita", async () => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa2");
    await resumeConfiguredWhatsappWebAccounts("org");
    expect(state.clients).toBe(0);
  });
  it("vencer la pausa habilita el botón pero no habilita el bot ni inicia el navegador", async () => {
    vi.setSystemTime(new Date("2026-11-02T19:24:59Z"));
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_UNTIL", "2026-11-02T19:25:00Z");
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa3");
    expect(isWhatsappWebAccountSuspended("wa3")).toBe(true);
    await vi.advanceTimersByTimeAsync(1001);
    expect(whatsappWebSnapshot("wa3")).toMatchObject({ enabled: true, manualOnly: true, state: "disconnected" });
    expect(isWhatsappWebAutomationPaused("wa3")).toBe(true);
    expect(state.clients).toBe(0);
  });
  it.each(["no-es-fecha", "2026-11-02T19:25:00"])("una fecha inválida o sin zona no levanta la pausa (%s)", (until) => {
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_UNTIL", until);
    expect(isWhatsappWebAccountSuspended("wa3")).toBe(true);
  });
  it("una desconexión manual conserva la causa sin anunciar un fallo de autenticación ni reiniciar Chromium", async () => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa2");
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("disconnected")?.("TIMEOUT");
    await vi.advanceTimersByTimeAsync(180000);
    expect(state.clients).toBe(1);
    expect(state.destroy).toHaveBeenCalledOnce();
    expect(state.persist).toHaveBeenCalledWith("org", "wa2", false);
    expect(whatsappWebSnapshot("wa2")).toMatchObject({ state: "disconnected", error: expect.stringContaining("TIMEOUT") });
    expect(whatsappWebSnapshot("wa2").error).not.toContain("requiere revisar");
  });
  it.each(["OPENING", "PAIRING", "TIMEOUT"])("una sesión manual se recupera de %s sin perder el navegador", async (socketState) => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa2");
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("ready")?.();
    await vi.advanceTimersByTimeAsync(0);
    state.getState.mockResolvedValue(socketState);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(state.destroy).not.toHaveBeenCalled();
    state.getState.mockResolvedValue("CONNECTED");
    await vi.advanceTimersByTimeAsync(30_000);
    state.getState.mockResolvedValue(socketState);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(state.destroy).not.toHaveBeenCalled();
    expect(state.clients).toBe(1);
    expect(whatsappWebSnapshot("wa2").state).toBe("ready");
  });
  it("un estado transitorio persistente detiene la línea manual tras el margen y conserva el motivo", async () => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa2");
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("ready")?.();
    await vi.advanceTimersByTimeAsync(0);
    state.getState.mockResolvedValue("TIMEOUT");
    await vi.advanceTimersByTimeAsync(149_999);
    expect(state.destroy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(state.destroy).toHaveBeenCalledOnce();
    expect(whatsappWebSnapshot("wa2")).toMatchObject({ state: "disconnected", error: expect.stringContaining("TIMEOUT") });
    await vi.advanceTimersByTimeAsync(180_000);
    expect(state.clients).toBe(1);
  });
  it("rechaza inicio directo sin crear un navegador y oculta QR", async () => {
    await expect(startWhatsappWeb("org", "wa3")).rejects.toThrow("suspendida");
    expect(state.clients).toBe(0);
    expect(whatsappWebSnapshot("wa3")).toMatchObject({ enabled: false, state: "disabled", qrDataUrl: null, error: expect.stringContaining("app oficial") });
  });
  it("el arranque respeta la suspensión aunque auto_connect siga activo y restaura la otra línea", async () => {
    await resumeConfiguredWhatsappWebAccounts("org");
    expect(state.clients).toBe(1);
    expect(whatsappWebSnapshot("wa2").state).toBe("starting");
    expect(state.options.takeoverOnConflict).toBe(false);
  });
  it("bloquea un envío directo incluso con un runtime que antes estaba listo", async () => {
    vi.stubGlobal("__strbxWhatsappWeb", new Map([["wa3", {
      accountId: "wa3", organizationId: "org", state: "ready",
      client: { sendMessage: state.send, pupPage: { evaluate: state.evaluate } },
    }]]));
    await expect(sendWhatsappWebText("wa3", "573001234567", "Prueba")).rejects.toThrow("suspendida");
    expect(state.send).not.toHaveBeenCalled(); expect(state.evaluate).not.toHaveBeenCalled();
  });
  it("impide reañadir el mismo número con otro ID cuando WhatsApp revela su identidad", async () => {
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "wa3,+573000000001");
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("ready")?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(whatsappWebSnapshot("wa2").state).toBe("disabled");
    expect(state.evaluate).not.toHaveBeenCalled();
    expect(state.destroy).toHaveBeenCalledOnce();
    expect(state.persist).toHaveBeenCalledWith("org", "wa2", false);
  });
  it.each(["LOGOUT", "TOS_BLOCK", "SMB_TOS_BLOCK", "PROXYBLOCK", "CONFLICT", "UNPAIRED_IDLE", "Max qrcode retries reached"])(
    "%s detiene el navegador y la reconexión, incluida la preferencia persistente", async (reason) => {
      await startWhatsappWeb("org", "wa2");
      state.handlers.get("disconnected")?.(reason);
      await vi.advanceTimersByTimeAsync(180_000);
      expect(state.persist).toHaveBeenCalledWith("org", "wa2", false);
      expect(state.destroy).toHaveBeenCalledOnce(); expect(state.clients).toBe(1);
      expect(whatsappWebSnapshot("wa2")).toMatchObject({ state: "auth_failure", error: expect.stringContaining(reason) });
    });
  it.each(["TOS_BLOCK", "SMB_TOS_BLOCK", "PROXYBLOCK"])("%s detiene la salida al recibir change_state, sin esperar al chequeo", async (reason) => {
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("change_state")?.(reason);
    expect(whatsappWebSnapshot("wa2")).toMatchObject({ state: "auth_failure", error: expect.stringContaining(reason) });
    expect(state.persist).toHaveBeenCalledWith("org", "wa2", false);
    expect(state.destroy).toHaveBeenCalledOnce();
    await expect(sendWhatsappWebText("wa2", "573001234567", "Prueba")).rejects.toThrow();
    expect(state.send).not.toHaveBeenCalled();
  });
  it("el QR tiene límite también en una cuenta automática", async () => {
    await startWhatsappWeb("org", "wa2");
    expect(state.options.qrMaxRetries).toBe(3);
  });
  it.each(["UNPAIRED", "UNPAIRED_IDLE"])("%s permite el emparejamiento inicial pero detiene una sesión ya vinculada", async (socketState) => {
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("change_state")?.(socketState);
    expect(whatsappWebSnapshot("wa2").state).toBe("starting");
    expect(state.destroy).not.toHaveBeenCalled();
    state.handlers.get("ready")?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(whatsappWebSnapshot("wa2").state).toBe("ready");
    state.handlers.get("change_state")?.(socketState);
    expect(whatsappWebSnapshot("wa2").state).toBe("auth_failure");
    expect(state.persist).toHaveBeenCalledWith("org", "wa2", false);
  });
  it("tres reconexiones fallidas agotan el presupuesto y desactivan auto_connect", async () => {
    await startWhatsappWeb("org", "wa2");
    for (const delay of [3_000, 6_000, 12_000]) {
      state.handlers.get("disconnected")?.("TIMEOUT");
      await vi.advanceTimersByTimeAsync(delay);
    }
    expect(state.clients).toBe(4);
    state.handlers.get("disconnected")?.("TIMEOUT");
    expect(state.persist).toHaveBeenCalledWith("org", "wa2", false);
    expect(whatsappWebSnapshot("wa2")).toMatchObject({ state: "disconnected", error: expect.stringContaining("3 reintentos") });
    await vi.advanceTimersByTimeAsync(300_000);
    expect(state.clients).toBe(4);
  });
  it("un bloqueo descubierto por el chequeo de salud tampoco genera reconexiones", async () => {
    await startWhatsappWeb("org", "wa2");
    state.handlers.get("ready")?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(whatsappWebSnapshot("wa2").state).toBe("ready");
    state.getState.mockResolvedValue("SMB_TOS_BLOCK");
    await vi.advanceTimersByTimeAsync(180_000);
    expect(state.persist).toHaveBeenCalledWith("org", "wa2", false);
    expect(state.destroy).toHaveBeenCalledOnce(); expect(state.clients).toBe(1);
  });
  it("una caída de red no se confunde con una sanción", () => {
    expect(requiresWhatsappSessionReview("TIMEOUT")).toBe(false);
    expect(requiresWhatsappSessionReview("Chromium se cerró inesperadamente")).toBe(false);
  });
});
