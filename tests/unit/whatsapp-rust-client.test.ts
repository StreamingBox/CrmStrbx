import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getWhatsappRustSnapshot,
  sendWhatsappRustMedia,
  sendWhatsappRustText,
  whatsappRustConfigured,
} from "@/server/whatsapp-rust/client";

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
});
