import { describe, expect, it } from "vitest";
import { hasGroundedLearningEvidence, safeLearningTrigger, safeLearningRule } from "@/lib/learning-policy";

describe("propuestas aprendidas: evidencia real y acotada", () => {
  it.each(["dato de acceso oculto", "[dato de acceso oculto]", "mensaje con datos de acceso ocultado", "[correo]", "cuánto vale", "listado precios", "no me sale acceso", "me regala la llave", "número 12345"])("descarta %s", (value) => expect(safeLearningTrigger(value)).toBeNull());
  it("conserva una petición concreta de intervención humana", () => {
    expect(safeLearningRule({ triggerPhrases: ["quiero devolución"], action: "handoff", quickReplyShortcut: null })).toBe(true);
  });
  it("combos requiere combos en todos los disparadores, no una pregunta de precio genérica", () => {
    expect(safeLearningRule({ triggerPhrases: ["precio combos", "cuánto vale"], action: "quick_reply", quickReplyShortcut: "combos" })).toBe(false);
    expect(safeLearningRule({ triggerPhrases: ["qué combos manejan"], action: "quick_reply", quickReplyShortcut: "combos" })).toBe(true);
  });
  it("nunca exporta atajos de soporte como respuestas aprendidas", () => {
    expect(safeLearningRule({ triggerPhrases: ["quiero más detalles"], action: "quick_reply", quickReplyShortcut: "enlace" })).toBe(false);
  });
  it.each(["Te cancelo al mismo número", "está desactivada la plataforma"])("reserva para el árbol fijo: %s", (value) => {
    expect(safeLearningTrigger(value)).toBeNull();
  });
  it("no aprende de un ejemplo ajeno al disparador o de respuestas ocultadas", () => {
    expect(hasGroundedLearningEvidence({ triggerPhrases: ["estoy de viaje"], examples: [
      { customer: "Me pueden ayudar por favor", owner: "Ya te debió haber cargado" },
    ] })).toBe(false);
    expect(hasGroundedLearningEvidence({ triggerPhrases: ["quiero devolución"], examples: [
      { customer: "Quiero devolución por favor", owner: "[mensaje con datos de acceso ocultado]" },
    ] })).toBe(false);
    expect(hasGroundedLearningEvidence({ triggerPhrases: ["quiero devolución", "tengo una reclamación"], examples: [
      { customer: "Quiero devolución por favor", owner: "Lo reviso con administración" },
    ] })).toBe(false);
  });
  it("exige evidencia legible para cada frase y conserva el aislamiento del ejemplo", () => {
    expect(hasGroundedLearningEvidence({ triggerPhrases: ["quiero devolución", "tengo una reclamación"], examples: [
      { customer: "Hola, quiero devolución por favor", owner: "Lo reviso con administración" },
      { customer: "Tengo una reclamacion pendiente", owner: "Voy a revisar el caso" },
    ] })).toBe(true);
  });
});
