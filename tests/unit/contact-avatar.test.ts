import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContactAvatar } from "@/components/avatar";

describe("avatar de contacto", () => {
  it("muestra la foto local si existe", () => {
    const html = renderToStaticMarkup(
      createElement(ContactAvatar, {
        name: "María López",
        seed: "contact-1",
        photoUrl: "/api/media/asset-1",
      })
    );
    expect(html).toContain('src="/api/media/asset-1"');
    expect(html).toContain("object-cover");
  });

  it("conserva las iniciales cuando WhatsApp no tiene foto", () => {
    const html = renderToStaticMarkup(
      createElement(ContactAvatar, { name: "María López", seed: "contact-1" })
    );
    expect(html).toContain("ML");
    expect(html).not.toContain("<img");
  });
});
