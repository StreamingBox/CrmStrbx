import { describe, expect, it } from "vitest";
import {
  downloadWhatsappProfilePicture,
  isWhatsappProfilePictureUrl,
} from "@/server/whatsapp-web/profile-pictures";

const PROFILE_URL = "https://pps.whatsapp.net/profile/photo";

describe("fotos de perfil de WhatsApp Web", () => {
  it("solo acepta HTTPS de los hosts conocidos de imágenes de WhatsApp", () => {
    expect(isWhatsappProfilePictureUrl(PROFILE_URL)).toBe(true);
    expect(isWhatsappProfilePictureUrl("http://pps.whatsapp.net/photo")).toBe(false);
    expect(isWhatsappProfilePictureUrl("https://example.com/photo")).toBe(false);
    expect(isWhatsappProfilePictureUrl("https://pps.whatsapp.net.example.com/photo")).toBe(false);
    expect(isWhatsappProfilePictureUrl("https://user:pass@pps.whatsapp.net/photo")).toBe(false);
  });

  it("sigue redirecciones solo si continúan dentro de WhatsApp", async () => {
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://mmg.whatsapp.net/profile/photo" },
        });
      }
      return new Response(Uint8Array.from([1, 2, 3]), {
        headers: { "content-type": "image/jpeg" },
      });
    };

    const picture = await downloadWhatsappProfilePicture(PROFILE_URL, fetcher);
    expect(calls).toBe(2);
    expect(picture?.mimeType).toBe("image/jpeg");
    expect(picture?.data).toEqual(Buffer.from([1, 2, 3]));

    calls = 0;
    const hostileRedirect: typeof fetch = async () => {
      calls += 1;
      return new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1/latest/meta-data" },
      });
    };
    expect(await downloadWhatsappProfilePicture(PROFILE_URL, hostileRedirect)).toBeNull();
    expect(calls).toBe(1);
  });

  it("rechaza contenido que no sea imagen segura o exceda 1 MiB", async () => {
    const htmlFetcher: typeof fetch = async () =>
      new Response("<script>alert(1)</script>", {
        headers: { "content-type": "text/html" },
      });
    expect(await downloadWhatsappProfilePicture(PROFILE_URL, htmlFetcher)).toBeNull();

    const largeFetcher: typeof fetch = async () =>
      new Response(new Uint8Array(1024 * 1024 + 1), {
        headers: { "content-type": "image/jpeg" },
      });
    expect(await downloadWhatsappProfilePicture(PROFILE_URL, largeFetcher)).toBeNull();
  });

  it("no consulta la red para una URL que no está permitida", async () => {
    let called = false;
    const fetcher: typeof fetch = async () => {
      called = true;
      return new Response();
    };
    expect(
      await downloadWhatsappProfilePicture("https://example.com/picture", fetcher)
    ).toBeNull();
    expect(called).toBe(false);
  });
});
