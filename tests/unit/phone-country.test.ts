import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContactNumberLabel } from "@/components/contact-number-label";
import { contactCountryFlag, phoneCountryFlag } from "@/lib/phone-country";

describe("bandera del país del contacto", () => {
  it("convierte teléfonos colombianos y estadounidenses en banderas", () => {
    expect(phoneCountryFlag("573247700307")).toBe("🇨🇴");
    expect(phoneCountryFlag("14155552671")).toBe("🇺🇸");
  });

  it("usa el teléfono aunque la identidad sea un JID numérico y omite LID", () => {
    expect(contactCountryFlag("573247700307", "573247700307@c.us")).toBe("🇨🇴");
    expect(contactCountryFlag("573247700307", "123456789@lid")).toBeNull();
  });

  it("mantiene la bandera para identidades sin @ y omite países desconocidos", () => {
    expect(contactCountryFlag("573247700307", "573247700307")).toBe("🇨🇴");
    expect(contactCountryFlag(null, "bsuid:123456")).toBeNull();
  });

  it("renderiza la bandera junto al consecutivo con la familia de emoji", () => {
    const html = renderToStaticMarkup(
      createElement(ContactNumberLabel, {
        clientNumber: 36,
        countryFlag: "🇨🇴",
        name: "Cliente",
      })
    );
    expect(html).toMatch(/>🇨🇴<\/span> Cliente #000036/);
    expect(html).toContain("Segoe UI Emoji");
    expect(html).not.toContain(">co<");
  });

  it("no dibuja bandera si no se identifica país", () => {
    const html = renderToStaticMarkup(
      createElement(ContactNumberLabel, {
        clientNumber: 24,
        countryFlag: null,
        name: "Contacto de WhatsApp",
      })
    );
    expect(html).toContain("Cliente #000024");
    expect(html).not.toContain("Segoe UI Emoji");
  });

  it("muestra el consecutivo propio del revendedor", () => {
    const html = renderToStaticMarkup(
      createElement(ContactNumberLabel, {
        clientNumber: 153,
        countryFlag: "🇨🇴",
        name: "PeliPup",
        isReseller: true,
        resellerNumber: 1,
      })
    );
    expect(html).toContain("Revendedor 0001");
    expect(html).not.toContain("Cliente #000153");
  });
});
