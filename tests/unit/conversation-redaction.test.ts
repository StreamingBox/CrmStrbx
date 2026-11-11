import { describe, expect, it } from "vitest";
import { redactConversationText } from "@/lib/conversation-redaction";

describe("evidencia comercial sin credenciales", () => {
  it.each([
    'Portal: https://example.com Usuario: demo Contraseña: DEMO!not-a-real-secret',
    '{"LicenseKey":"DEMO-0000-AAAA-0000-AAAA-0000-AAAA"}',
    '**Contraseña**: DEMO!not-a-real-secret',
    'API Key: sk-demo-not-a-real-key',
    'Orden: ORD-DEMO Pedido múltiple',
    'access_token: DEMO-not-a-real-token',
    '{"refreshToken":"DEMO-not-a-real-token"}',
    'ACCESS = DEMO!not-a-real-secret',
    'Username: demo Password: test',
    'Authorization: Bearer DEMO-not-a-real-token',
    '**Login**: demo',
    'access_key: demo-secret-only-letters',
    'clientSecret=demo-secret-only-letters',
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
  it.each([
    "abc123", "A9BC2D!", "Abc!2345", "DEMO_key", "DEMO#pass",
    "sk-demo-key", "SK-demo-key", "ghp_DEMOkey", "eyJkZW1v.eyJ0ZXN0.c2ln",
  ])("oculta el token suelto y dentro de una frase: %s", (token) => {
    expect(redactConversationText(token)).toBe("[dato de acceso oculto]");
    expect(redactConversationText(`Aquí está ${token}, gracias`)).not.toContain(token);
    expect(redactConversationText(`Aquí está ${token}, gracias`)).toContain("gracias");
  });
  it.each([
    "La contraseña no es así", "No me llega el código de acceso",
    "Necesito cambiar mi clave", "Mi usuario no puede entrar",
    "El código es incorrecto", "La clave es que necesito ayuda",
    "Quiero Netflix en 4K y 1080p", "Tengo ChatGPT-4 y necesito información",
    "Claro que sí, $12.000 por 30 días", "Quiero dos cuentas por tres meses",
    "Mi acceso está desactivado", "Necesito un token para acceder",
    "La contraseña es la misma", "La clave es corta", "El código es de Netflix",
    "La contraseña es inválida", "El código es erróneo",
  ])("conserva el lenguaje normal sin convertirlo en credenciales: %s", (text) => {
    expect(redactConversationText(text)).toBe(text);
  });
  it("oculta credenciales en lenguaje de entrega sin eliminar una descripción de error", () => {
    expect(redactConversationText("La clave es demosecreta")).not.toContain("demosecreta");
    expect(redactConversationText("El pin es 7654")).not.toContain("7654");
    expect(redactConversationText("Bearer DEMO.key-123")).not.toContain("DEMO.key-123");
  });
  it("sanea antes de truncar y respeta el límite del ejemplo", () => {
    const text = "Quiero información ".repeat(25) + " access_token: DEMO-final-secret";
    expect(redactConversationText(text, 40)).toBe("[mensaje con datos de acceso ocultado]");
    expect(redactConversationText("Quiero información ".repeat(40), 40)).toHaveLength(40);
  });
  it("no confunde un párrafo largo de texto corriente con un archivo base64", () => {
    const text = "Quiero informacion sobre los precios y los planes disponibles para mi familia. ".repeat(8);
    expect(redactConversationText(text, 1000)).toBe(text.trim());
    const withoutPunctuation = "Quiero informacion sobre los precios y planes disponibles ".repeat(8);
    expect(redactConversationText(withoutPunctuation, 1000)).toBe(withoutPunctuation.trim());
    expect(redactConversationText("data:application/pdf;base64," + "A".repeat(400))).toBe("[contenido de archivo oculto]");
    expect(redactConversationText("A".repeat(5000) + "!")).toBe("[dato de acceso oculto]!");
  });
  it("la redacción repetida no rompe los marcadores de acceso", () => {
    const text = "La clave es Abc123 gracias";
    const result = redactConversationText(text);
    expect(result).toBe("La clave es [dato de acceso oculto] gracias");
    expect(redactConversationText(result)).toBe(result);
  });
});
