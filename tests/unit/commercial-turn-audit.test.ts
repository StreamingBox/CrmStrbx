import { describe, expect, it } from "vitest";
import { saludoDesactualizado, anteponerSaludoComercial } from "@/lib/commercial-greeting";
import { esSolicitudSoporteCuenta } from "@/server/bot/support-intent";
describe("primer turno y reactivaciones del 6 de noviembre", () => {
  it("omite la pregunta que el cliente ya contestó en otro mensaje", () => {
    expect(saludoDesactualizado("Hola ¿En qué plataforma tienes interés?", ["Buenas tardes", "Qué precio tiene Disney?"])).toBe(true);
    expect(saludoDesactualizado("Hola ¿En qué plataforma tienes interés?", ["Buenas tardes"])).toBe(false);
    expect(saludoDesactualizado("Claro que sí, tiene un valor de 12.000", ["Disney"])).toBe(false);
  });
  it("conserva el texto de oferta y un único saludo horario", () => {
    expect(anteponerSaludoComercial("Hola. Oferta aprobada", new Date("2026-11-06T23:00:00Z"))).toBe("¡Buenas tardes! Oferta aprobada");
  });
  it.each(["hbomax", "Comparto comprobante de pago", "Ya pagué", "No puedo entrar", "Me pide un código"])("cancela el saludo pendiente ante un turno específico: %s", (text) => {
    expect(saludoDesactualizado("Hola ¿En qué plataforma tienes interés?", [text])).toBe(true);
  });
  it("trata reactivar como posventa salvo compra nueva explícita", () => {
    expect(esSolicitudSoporteCuenta("Para hacer reactivar el Disney")).toBe(true);
    expect(esSolicitudSoporteCuenta("Quiero comprar otra pantalla Netflix, no renovar")).toBe(false);
  });
});
