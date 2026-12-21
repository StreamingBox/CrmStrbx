import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("entrypoint de WhatsApp", () => {
  it("no instala Chromium cuando WhatsApp Web está apagado", async () => {
    const script = await readFile(new URL("../../vocero-entrypoint.sh", import.meta.url), "utf8");
    const inicio = script.indexOf("install_whatsapp_browser() {");
    const fin = script.indexOf("# Vacía cuenta como ausente", inicio);
    const instalador = script.slice(inicio, fin);
    const apagado = instalador.indexOf('[ "${WHATSAPP_WEB_ENABLED:-on}" != "off" ] || return 0');
    const instalacion = instalador.indexOf("apk add --no-cache chromium-headless-shell");

    expect(inicio).toBeGreaterThanOrEqual(0);
    expect(apagado).toBeGreaterThanOrEqual(0);
    expect(instalacion).toBeGreaterThan(apagado);
  });
});
