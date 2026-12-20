import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadWebFileWithRetries, incomingWebFile } from "@/server/whatsapp-web/media";

afterEach(() => vi.useRealTimers());

const id = { fromMe: false, remote: "cliente@lid", id: "MEDIA1" };

describe("recepción de toda la multimedia por QR", () => {
  it.each([
    ["image", "image", "image/jpeg"],
    ["audio", "audio", "audio/mpeg"],
    ["ptt", "audio", "audio/ogg; codecs=opus"],
    ["video", "video", "video/mp4"],
    ["document", "document", "application/pdf"],
    ["sticker", "sticker", "image/webp"],
  ])("registra %s como %s sin esperar la descarga del archivo", async (type, kind, mime) => {
    const downloadMedia = vi.fn().mockResolvedValue({
      data: Buffer.from("archivo de prueba").toString("base64"), mimetype: mime!, filename: "archivo",
    });
    const media = await incomingWebFile({
      id, type: type!, body: "Descripción", hasMedia: true,
      downloadMedia,
    });
    expect(media).toMatchObject({ kind, caption: "Descripción", fetchStatus: "pending",
      payload: { whatsappWebMessageId: "false_cliente@lid_MEDIA1" } });
    expect(downloadMedia).not.toHaveBeenCalled();
  });

  it("no pierde el mensaje cuando la metadata todavía no llegó", async () => {
    const downloadMedia = vi.fn();
    const media = await incomingWebFile({ id, type: "image", body: "Foto", hasMedia: false, downloadMedia });
    expect(media).toMatchObject({ kind: "image", caption: "Foto", fetchStatus: "pending",
      payload: { whatsappWebMessageId: "false_cliente@lid_MEDIA1" } });
    expect(downloadMedia).not.toHaveBeenCalled();
  });

  it("conserva el adjunto pendiente aunque la descarga tarde", async () => {
    const downloadMedia = vi.fn(() => new Promise<never>(() => {}));
    const media = await incomingWebFile({ id, type: "ptt", body: "", hasMedia: true, downloadMedia });
    expect(media).toMatchObject({ kind: "audio", fetchStatus: "pending" });
    expect(downloadMedia).not.toHaveBeenCalled();
  });

  it("relee el modelo y recupera una descarga que al principio no estaba lista", async () => {
    vi.useFakeTimers();
    const file = { data: "YXVkaW8=", mimetype: "audio/ogg" };
    const load = vi.fn().mockResolvedValueOnce({ hasMedia: false }).mockResolvedValue({
      hasMedia: true, downloadMedia: async () => file,
    });
    const result = downloadWebFileWithRetries(load);
    await vi.runAllTimersAsync();
    expect(await result).toEqual(file);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("la recuperación masiva puede limitarse a un intento", async () => {
    const load = vi.fn().mockResolvedValue(null);
    await expect(downloadWebFileWithRetries(load, 1)).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("un fallo permanente termina tras tres intentos y conserva el error", async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockRejectedValue(new Error("Archivo expirado"));
    const result = downloadWebFileWithRetries(load);
    const assertion = expect(result).rejects.toThrow("Archivo expirado");
    await vi.runAllTimersAsync();
    await assertion;
    expect(load).toHaveBeenCalledTimes(3);
  });
});
