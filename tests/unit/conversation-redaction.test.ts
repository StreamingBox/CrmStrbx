import { describe, expect, it } from "vitest";
import { redactConversationText } from "@/lib/conversation-redaction";

describe("evidencia comercial sin credenciales", () => {
  it.each([
    'Portal: https://example.com Usuario: demo Contraseña: DEMO!not-a-real-secret',
    '{"LicenseKey":"DEMO-0000-AAAA-0000-AAAA-0000-AAAA"}',
    '**Contraseña**: DEMO!not-a-real-secret',
    'API Key: sk-demo-not-a-real-key',
    'Orden: ORD-DEMO Pedido múltiple',
  ])("omite el mensaje completo con campos de credenciales: %s", (text) => {
    expect(redactConversationText(text)).toBe("[mensaje con datos de acceso ocultado]");
  });
  it("elimina tokens largos, códigos y datos personales sin enviar el original", () => {
    const result = redactConversationText("DEMO-AAAA-BBBB-CCCC-DDDD-EEEE-FFFF correo demo@example.com teléfono +573001234567");
    expect(result).not.toContain("DEMO-AAAA");
    expect(result).not.toContain("demo@example.com");
    expect(result).not.toContain("573001234567");
    expect(redactConversationText("A9BC2D")).toBe("[dato de acceso oculto]");
  });
  it("excluye archivos base64 y conserva preguntas de soporte y precios legibles", () => {
    expect(redactConversationText("/9j/" + "A".repeat(400))).toBe("[contenido de archivo oculto]");
    expect(redactConversationText("La contraseña no es así")).toBe("La contraseña no es así");
    expect(redactConversationText("Claro que sí, $12.000 por 30 días")).toContain("$12.000 por 30 días");
  });
});
