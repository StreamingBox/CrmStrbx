import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  getWhatsappRustSnapshot,
  lineaWhatsappRustConfigurada,
  markWhatsappRustChatRead,
  reactWhatsappRustMessage,
  sendWhatsappRustMedia,
  sendWhatsappRustText,
  whatsappRustAccountConfigured,
  whatsappRustConfigured,
} from "@/server/whatsapp-rust/client";
import { claveMensajeWhatsappRust, idMensajeRust } from "@/server/whatsapp-rust/identidad";

const state = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
  fetch: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ getEnv: () => state.env }));

beforeEach(() => {
  state.env = {
    WHATSAPP_RUST_ENABLED: "on",
    WHATSAPP_RUST_URL: "http://whatsapp-rust:8080/",
    WHATSAPP_RUST_API_TOKEN: "a".repeat(64),
    WHATSAPP_RUST_CRM_TOKEN: "b".repeat(64),
  };
  state.fetch.mockReset();
  vi.stubGlobal("fetch", state.fetch);
});

afterEach(() => vi.unstubAllGlobals());

describe("cliente interno del piloto WhatsApp-Rust", () => {
  it("exige configuración completa y dos secretos válidos", () => {
    expect(whatsappRustConfigured()).toBe(true);
    state.env.WHATSAPP_RUST_CRM_TOKEN = "short";
    expect(whatsappRustConfigured()).toBe(false);
    state.env.WHATSAPP_RUST_CRM_TOKEN = state.env.WHATSAPP_RUST_API_TOKEN;
    expect(whatsappRustConfigured()).toBe(false);
  });

  it("reconoce el piloto y valida la línea migrada por ID y teléfono", () => {
    expect(whatsappRustAccountConfigured("waweb_rust_pilot", "573247760836")).toBe(true);
    state.env.WHATSAPP_RUST_LINES = JSON.stringify({
      waweb_linea2: { url: "http://whatsapp-rust-linea2:8080", phone: "573001234567" },
    });
    state.env.WHATSAPP_RUST_LINES_API_TOKEN = "c".repeat(64);
    state.env.WHATSAPP_RUST_LINES_CRM_TOKEN = "d".repeat(64);
    expect(lineaWhatsappRustConfigurada("waweb_linea2", "573001234567")).toBe(true);
    expect(whatsappRustAccountConfigured("waweb_linea2", "+57 300 123 4567")).toBe(true);
    expect(whatsappRustAccountConfigured("waweb_linea2", "573009999999")).toBe(false);
  });

  it("pasa al CRM el mapa y los secretos de las líneas migradas", () => {
    const compose = readFileSync(new URL("../../deploy/vps/crm/docker-compose.whatsapp-migracion.yml", import.meta.url), "utf8");
    const runbook = readFileSync(new URL("../../deploy/vps/README.md", import.meta.url), "utf8");
    for (const variable of [
      "WHATSAPP_RUST_LINES:",
      "WHATSAPP_RUST_LINES_API_TOKEN:",
      "WHATSAPP_RUST_LINES_CRM_TOKEN:",
    ]) {
      expect(compose).toContain(variable);
    }
    expect(runbook).toContain("-f deploy/vps/crm/docker-compose.whatsapp-migracion.yml");
  });

  it("consulta y valida el estado sin exponer la llave al navegador", async () => {
    state.fetch.mockResolvedValue(new Response(JSON.stringify({
      state: "qr", qr: "qr-payload", phone: null, error: null,
    }), { status: 200 }));

    await expect(getWhatsappRustSnapshot()).resolves.toMatchObject({ state: "qr", qr: "qr-payload" });
    expect(state.fetch).toHaveBeenCalledOnce();
    const [url, init] = state.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://whatsapp-rust:8080/status");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${"a".repeat(64)}`);
  });

  it("rechaza estados mal formados y envíos sin confirmación", async () => {
    state.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ state: "connected" }), { status: 200 }));
    await expect(getWhatsappRustSnapshot()).rejects.toThrow("estado de conexión inválido");

    state.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(sendWhatsappRustText({ accountId: "waweb_rust_pilot", recipient: "573001234567", text: "Hola" }))
      .rejects.toThrow("no confirmó el envío");
  });

  it("envía stickers WebP por la línea Rust como media sticker", async () => {
    state.env.WHATSAPP_RUST_LINES = JSON.stringify({
      waweb_linea2: { url: "http://whatsapp-rust-linea2:8080", phone: "573001234567" },
    });
    state.env.WHATSAPP_RUST_LINES_API_TOKEN = "c".repeat(64);
    state.fetch.mockImplementation(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messageId: string };
      return new Response(JSON.stringify({ messageId: body.messageId }), { status: 200 });
    });

    await expect(sendWhatsappRustMedia({
      accountId: "waweb_linea2",
      recipient: "573001234567",
      kind: "sticker",
      mimeType: "image/webp",
      dataBase64: "UklGRg==",
    })).resolves.toMatch(/^web:waweb_linea2:true_/);

    const [url, init] = state.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://whatsapp-rust-linea2:8080/send-media");
    expect(JSON.parse(String(init.body))).toMatchObject({
      accountId: "waweb_linea2",
      kind: "sticker",
      mimeType: "image/webp",
      dataBase64: "UklGRg==",
    });
  });

  it("envía una reacción por la misma línea Rust y conserva la clave original del mensaje", async () => {
    state.env.WHATSAPP_RUST_LINES = JSON.stringify({
      waweb_linea2: { url: "http://whatsapp-rust-linea2:8080", phone: "573001234567" },
    });
    state.env.WHATSAPP_RUST_LINES_API_TOKEN = "c".repeat(64);
    state.fetch.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const waMessageId = idMensajeRust({
      accountId: "waweb_linea2",
      jid: "120363012345@g.us",
      id: "ABC123",
      fromMe: false,
      participant: "573009876543@s.whatsapp.net",
    });

    await expect(reactWhatsappRustMessage({
      accountId: "waweb_linea2",
      waMessageId,
      emoji: "❤️",
    })).resolves.toBeUndefined();

    const [url, init] = state.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://whatsapp-rust-linea2:8080/react");
    expect(JSON.parse(String(init.body))).toEqual({
      accountId: "waweb_linea2",
      remoteJid: "120363012345@g.us",
      messageId: "ABC123",
      fromMe: false,
      participant: "573009876543@s.whatsapp.net",
      emoji: "❤️",
    });
  });

  it("confirma que el servicio Rust marcó el chat leído en WhatsApp", async () => {
    state.env.WHATSAPP_RUST_LINES = JSON.stringify({
      waweb_linea2: { url: "http://whatsapp-rust-linea2:8080", phone: "573001234567" },
    });
    state.env.WHATSAPP_RUST_LINES_API_TOKEN = "c".repeat(64);
    state.fetch.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const messages = [{ remoteJid: "573001234567@c.us", id: "ABC123", participant: null }];
    await expect(markWhatsappRustChatRead({
      accountId: "waweb_linea2",
      remoteJid: "573001234567",
      messages,
    })).resolves.toBeUndefined();

    const [url, init] = state.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://whatsapp-rust-linea2:8080/mark-read");
    expect(JSON.parse(String(init.body))).toEqual({
      accountId: "waweb_linea2",
      remoteJid: "573001234567",
      messages,
    });
  });

  it("no da por leída una conversación sin confirmación del servicio", async () => {
    state.fetch.mockResolvedValue(new Response(JSON.stringify({ state: "ready" }), { status: 200 }));
    await expect(markWhatsappRustChatRead({
      accountId: "waweb_rust_pilot",
      remoteJid: "573001234567",
      messages: [],
    })).rejects.toThrow("no confirmó que el chat quedó leído");
  });

  it("no envía reacciones con una referencia de otra línea o mal formada", async () => {
    await expect(reactWhatsappRustMessage({
      accountId: "waweb_linea2",
      waMessageId: "web:waweb_otra:true_573001234567@c.us_ABC123",
      emoji: "👍",
    })).rejects.toThrow("no pertenece a la línea");
    expect(state.fetch).not.toHaveBeenCalled();
  });

  it("descompone referencias de grupo y rechaza referencias incompletas", () => {
    expect(claveMensajeWhatsappRust("web:waweb_linea2:false_120363012345@g.us_ABC123_573009876543@c.us"))
      .toEqual({
        accountId: "waweb_linea2",
        jid: "120363012345@g.us",
        id: "ABC123",
        fromMe: false,
        participant: "573009876543@c.us",
      });
    expect(claveMensajeWhatsappRust("web:waweb_linea2:broken")).toBeNull();
  });
});
