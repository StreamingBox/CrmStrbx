import { describe, expect, it } from "vitest";
import { isAnimatedWebp } from "@/lib/stickers";
import { validateOutgoing } from "@/server/whatsapp/media";

describe("stickers conservan animación y límites", () => {
  it("lee la bandera VP8X y rechaza coincidencias en archivos que no son WebP", () => {
    const data = Buffer.alloc(30);
    data.write("RIFF", 0); data.write("WEBP", 8); data.write("VP8X", 12);
    data.writeUInt32LE(10, 16);
    expect(isAnimatedWebp(data)).toBe(false);
    data[20] = 2;
    expect(isAnimatedWebp(data)).toBe(true);
    expect(isAnimatedWebp(Buffer.from("un archivo ANIM de prueba"))).toBe(false);
  });
  it("acepta un WebP animado de 300 KB sin aceptar ese tamaño para uno estático", () => {
    expect(validateOutgoing("image/webp", 300 * 1024, true, true)).toBe("sticker");
    expect(() => validateOutgoing("image/webp", 300 * 1024, true)).toThrow();
    expect(() => validateOutgoing("image/webp", 501 * 1024, true, true)).toThrow();
    expect(() => validateOutgoing("image/png", 50, true, true)).toThrow();
  });
});
