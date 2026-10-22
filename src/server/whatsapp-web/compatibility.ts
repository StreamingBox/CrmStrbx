/** Forma mínima del runtime del navegador; este código se ejecuta con evaluate. */
type WebMessageKey = {
  _serialized?: string;
  $1?: string;
  fromMe: boolean;
  remote: string | { _serialized: string };
  id: string;
  participant?: string | { _serialized: string };
  toString(): string;
};

type MediaDownloadOptions = {
  mimetype?: string;
  filehash?: string;
  directPath?: string;
  [key: string]: unknown;
};

type WebDownloadManager = {
  downloadAndMaybeDecrypt: ((options: MediaDownloadOptions) => Promise<unknown>) & {
    strbxMediaMime?: boolean;
  };
};

/**
 * WhatsApp eliminó MsgKey._serialized en octubre de 2026. La versión fijada
 * de whatsapp-web.js todavía lo usa para recuperar el mensaje recién enviado.
 * Sin este puente el envío puede llegar, pero sendMessage devuelve undefined.
 * Función autocontenida: Puppeteer la ejecuta dentro de WhatsApp Web.
 */
export function installWhatsappWebCompatibility(): void {
  const scope = globalThis as unknown as {
    require(name: string): unknown;
    WWebJS: {
      processMediaData?: ((...args: unknown[]) => Promise<{
        toJSON?: () => Record<string, unknown>;
        [key: string]: unknown;
      }>) & { strbxSafeMedia?: boolean };
      getMessageModel: ((message: unknown) => Record<string, unknown>) & {
        strbxMessageKeys?: boolean | number;
      };
    };
  };
  const keyPrototype = (scope.require("WAWebMsgKey") as { prototype: WebMessageKey }).prototype;
  if (!("_serialized" in keyPrototype)) {
    Object.defineProperty(keyPrototype, "_serialized", {
      configurable: true,
      get(this: WebMessageKey) {
        return this.toString();
      },
      set(this: WebMessageKey, value: string) {
        // También acepta versiones anteriores que asignan su propio caché.
        Object.defineProperty(this, "_serialized", {
          value, writable: true, enumerable: true, configurable: true,
        });
      },
    });
  }

  const downloader = (scope.require("WAWebDownloadManager") as {
    downloadManager?: WebDownloadManager;
  }).downloadManager;
  const originalDownload = downloader?.downloadAndMaybeDecrypt;
  if (downloader && originalDownload && !originalDownload.strbxMediaMime) {
    const compatibleDownload = function (
      this: WebDownloadManager,
      options: MediaDownloadOptions
    ) {
      let request = options;
      if (!options.mimetype) {
        const { Msg } = scope.require("WAWebCollections") as {
          Msg: { getModelsArray(): Array<{
            filehash?: string;
            directPath?: string;
            mimetype?: string;
          }> };
        };
        const message = Msg.getModelsArray().find((candidate) =>
          (options.filehash && candidate.filehash === options.filehash) ||
          (options.directPath && candidate.directPath === options.directPath)
        );
        if (message?.mimetype) request = { ...options, mimetype: message.mimetype };
      }
      // El gestor actual exige el MIME para validar el archivo. Una sola
      // descarga, con todos los parámetros originales de cifrado y señal.
      return originalDownload.call(this, request);
    };
    compatibleDownload.strbxMediaMime = true;
    downloader.downloadAndMaybeDecrypt = compatibleDownload;
  }

  const originalMedia = scope.WWebJS.processMediaData;
  if (originalMedia && !originalMedia.strbxSafeMedia) {
    const compatibleMedia = async (...args: unknown[]) => {
      const media = await originalMedia(...args);
      const fields = { ...media, ...(media.toJSON ? media.toJSON() : {}) };
      // MediaData.__x_id colisiona con el ID interno del Msg al hacer spread:
      // el constructor de WhatsApp queda sin remitente y rechaza el adjunto.
      // Conserva los campos de media y excluye su identificador de modelo.
      delete fields.__x_id;
      delete fields.toJSON;
      return fields;
    };
    compatibleMedia.strbxSafeMedia = true;
    scope.WWebJS.processMediaData = compatibleMedia;
  }

  const original = scope.WWebJS.getMessageModel;
  if (original.strbxMessageKeys === 2) return;

  const compatible = (message: unknown): Record<string, unknown> => {
    const model = original(message);
    const key = model.id as WebMessageKey;
    const remote = typeof key.remote === "string"
      ? key.remote
      : key.remote._serialized;
    const participant = typeof key.participant === "object"
      ? key.participant._serialized
      : key.participant;
    // Las propiedades heredadas no sobreviven al JSON de Puppeteer. Materializa
    // la llave completa tanto para salientes como para eventos entrantes/echo.
    model.id = {
      ...key,
      remote,
      // $1 conserva sufijos nativos (p. ej. _out en notas de voz). Reconstruir
      // solo tres componentes produce un ID que Msg.get() no puede encontrar.
      _serialized: key.$1 ?? key._serialized ??
        `${key.fromMe}_${remote}_${key.id}${participant ? `_${participant}` : ""}`,
    };
    return model;
  };
  compatible.strbxMessageKeys = 2;
  scope.WWebJS.getMessageModel = compatible;
}

/** Llave estable incluso si un evento llegó antes de instalar el puente. */
export function whatsappWebMessageId(key: {
  _serialized?: string;
  $1?: string;
  fromMe?: boolean;
  remote?: string | { _serialized: string };
  id?: string;
  participant?: string | { _serialized: string };
}): string {
  if (key.$1) return key.$1;
  if (key._serialized) return key._serialized;
  const remote = typeof key.remote === "string" ? key.remote : key.remote?._serialized;
  const participant = typeof key.participant === "string"
    ? key.participant
    : key.participant?._serialized;
  if (key.id && remote && typeof key.fromMe === "boolean") {
    return `${key.fromMe}_${remote}_${key.id}${participant ? `_${participant}` : ""}`;
  }
  throw new Error("WhatsApp no devolvió un identificador válido para el mensaje");
}
