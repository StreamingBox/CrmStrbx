import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installWhatsappWebCompatibility,
  whatsappWebMessageId,
} from "@/server/whatsapp-web/compatibility";

afterEach(() => vi.unstubAllGlobals());

describe("IDs actuales de WhatsApp Web", () => {
  it("recupera el mensaje enviado cuando MsgKey ya no tiene _serialized", () => {
    class Key {
      fromMe = true;
      remote = "27947973005491@lid";
      id = "TEST1";
      toString() { return `${this.fromMe}_${this.remote}_${this.id}`; }
    }
    const key = new Key();
    const message = { id: key };
    const messages = new Map([[key.toString(), message]]);
    const utils = { getMessageModel: () => ({ id: key, body: "prueba" }) };
    vi.stubGlobal("require", () => Key);
    vi.stubGlobal("WWebJS", utils);

    // Esta es la búsqueda que hace whatsapp-web.js al terminar de enviar.
    expect(messages.get((key as Key & { _serialized?: string })._serialized!)).toBeUndefined();
    installWhatsappWebCompatibility();
    const serialized = (key as Key & { _serialized: string })._serialized;
    expect(messages.get(serialized)).toBe(message);
    expect(JSON.parse(JSON.stringify(utils.getMessageModel())).id._serialized)
      .toBe("true_27947973005491@lid_TEST1");
    const installed = utils.getMessageModel;
    installWhatsappWebCompatibility();
    expect(utils.getMessageModel).toBe(installed);
  });

  it("acepta también constructores antiguos que asignan _serialized", () => {
    class OldKey {
      _serialized: string;
      constructor() { this._serialized = "true_123@c.us_TEST2"; }
      toString() { return this._serialized; }
    }
    vi.stubGlobal("require", () => OldKey);
    vi.stubGlobal("WWebJS", { getMessageModel: () => ({}) });
    installWhatsappWebCompatibility();
    const key = new OldKey();
    expect(key._serialized).toBe("true_123@c.us_TEST2");
    expect(key.toString()).toBe(key._serialized);
  });

  it("evita que el ID interno de media borre el ID del mensaje saliente", async () => {
    class Key { toString() { return "true_123@c.us_IMAGE"; } }
    const utils = {
      getMessageModel: () => ({}),
      processMediaData: async () => ({
        __x_id: undefined,
        preview: "preview",
        toJSON: () => ({ type: "image", filehash: "hash", directPath: "/media" }),
      }),
    };
    vi.stubGlobal("require", () => Key);
    vi.stubGlobal("WWebJS", utils);
    installWhatsappWebCompatibility();
    const media = await utils.processMediaData();
    expect(media).not.toHaveProperty("__x_id");
    expect(media).toMatchObject({
      type: "image", filehash: "hash", directPath: "/media", preview: "preview",
    });
    const installed = utils.processMediaData;
    installWhatsappWebCompatibility();
    expect(utils.processMediaData).toBe(installed);
  });

  it.each(["image/jpeg", "audio/ogg; codecs=opus", "audio/mpeg", "video/mp4", "application/pdf", "image/webp"])(
    "descarga multimedia entrante con MIME %s y sin repetir la descarga", async (mime) => {
    class Key { toString() { return "id"; } }
    const originalDownload = vi.fn(async (options: { mimetype?: string }) => {
      if (options.mimetype !== mime) throw new Error("InvalidMediaFileType");
      return new Uint8Array([255, 216, 255, 217]);
    });
    const manager = { downloadAndMaybeDecrypt: originalDownload };
    vi.stubGlobal("require", (name: string) => {
      if (name === "WAWebDownloadManager") return { downloadManager: manager };
      if (name === "WAWebCollections") return { Msg: { getModelsArray: () => [
        { filehash: "otra", mimetype: "application/pdf" },
        { filehash: "foto", directPath: "/imagen", mimetype: mime },
      ] } };
      return Key;
    });
    vi.stubGlobal("WWebJS", { getMessageModel: () => ({}) });
    installWhatsappWebCompatibility();
    const options = { filehash: "foto", directPath: "/imagen", signal: "original" };
    const download = manager.downloadAndMaybeDecrypt as (options: object) => Promise<unknown>;
    expect(await download(options)).toEqual(new Uint8Array([255, 216, 255, 217]));
    expect(originalDownload).toHaveBeenCalledOnce();
    expect(originalDownload).toHaveBeenCalledWith({ ...options, mimetype: mime });
    expect(options).not.toHaveProperty("mimetype");
    installWhatsappWebCompatibility();
    expect(manager.downloadAndMaybeDecrypt).toBe(download);
  });

  it("conserva el MIME explícito y los errores reales de descarga", async () => {
    class Key { toString() { return "id"; } }
    const failure = new Error("Archivo no disponible");
    const originalDownload = vi.fn().mockRejectedValue(failure);
    const manager = { downloadAndMaybeDecrypt: originalDownload };
    vi.stubGlobal("require", (name: string) => name === "WAWebDownloadManager"
      ? { downloadManager: manager } : Key);
    vi.stubGlobal("WWebJS", { getMessageModel: () => ({}) });
    installWhatsappWebCompatibility();
    const request = { mimetype: "image/png", filehash: "foto" };
    await expect(manager.downloadAndMaybeDecrypt(request)).rejects.toBe(failure);
    expect(originalDownload).toHaveBeenCalledOnce();
    expect(originalDownload).toHaveBeenCalledWith(request);
  });

  it("construye la misma llave para envío y echo sin confundir contactos", () => {
    const key = { fromMe: true, remote: "27947973005491@lid", id: "TEST3" };
    expect(whatsappWebMessageId(key)).toBe("true_27947973005491@lid_TEST3");
    expect(whatsappWebMessageId({ ...key, _serialized: whatsappWebMessageId(key) }))
      .toBe(whatsappWebMessageId(key));
    expect(whatsappWebMessageId({ ...key, remote: "otro@lid" }))
      .not.toBe(whatsappWebMessageId(key));
  });

  it("conserva el sufijo nativo de una nota de voz al cruzar Puppeteer", () => {
    class Key {
      fromMe = true;
      remote = { _serialized: "cliente@lid" };
      id = "VOICE";
      self = "out";
      $1 = "true_cliente@lid_VOICE_out";
      toString() { return this.$1; }
    }
    const key = new Key();
    const utils = { getMessageModel: () => ({ id: { ...key, remote: "cliente@lid" } }) };
    vi.stubGlobal("require", () => Key);
    vi.stubGlobal("WWebJS", utils);
    installWhatsappWebCompatibility();
    const model = JSON.parse(JSON.stringify(utils.getMessageModel()));
    expect(model.id._serialized).toBe(key.$1);
    expect(whatsappWebMessageId(model.id)).toBe(key.$1);
  });

  it("rechaza IDs incompletos en vez de colapsar mensajes como web:undefined", () => {
    expect(() => whatsappWebMessageId({ id: "TEST" })).toThrow("identificador válido");
  });
});
