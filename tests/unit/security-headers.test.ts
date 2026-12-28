import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "@/lib/security-headers";

describe("encabezados de seguridad HTTP", () => {
  const headers = new Map(SECURITY_HEADERS.map(({ key, value }) => [key, value]));

  it("impide objetos y la incrustación del CRM en sitios ajenos", () => {
    expect(headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
  });

  it("reduce filtraciones de URL y MIME sniffing", () => {
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("mantiene HTTPS en visitas futuras", () => {
    expect(headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
  });
});
