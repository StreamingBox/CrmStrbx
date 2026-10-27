import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/agent-roles";
import { commercialGuideContent } from "@/server/agent-guide/content";

describe("Guía comercial aprobada del dueño", () => {
  it("conserva instrucciones propias y distingue ejemplos, canales y novedades", () => {
    const result = commercialGuideContent("Guía de prueba", { instructions: "Habla de tú", escalationRules: "Reclamos al dueño" });
    expect(result.instructions).toContain("Habla de tú");
    expect(result.instructions).toContain("NO tarifas vigentes");
    expect(result.instructions).toContain("No la apliques por otra línea de WhatsApp");
    expect(result.instructions).toContain("novedad no cubierta se pasan al dueño");
    expect(result.instructions).toContain("EJECUTA la herramienta handoff/escalar en ese mismo turno");
    expect(result.content).toContain("Cada afirmación necesita otra respuesta comercial aprobada");
    expect(result.escalationRules).toContain("Reclamos al dueño");
    expect(result.tools).toEqual(["ficha", "escalar"]);
  });
  it("actualiza sin duplicar las reglas y reemplaza solo el preset genérico", () => {
    const first = commercialGuideContent("Documento", { instructions: ROLES.calificador.instrucciones, escalationRules: ROLES.calificador.reglasDeEscalado });
    const again = commercialGuideContent("Documento", first);
    expect(again).toEqual(first);
    expect(first.instructions).toContain(ROLES.asistente_comercial.instrucciones);
  });
  it("falla antes de truncar documentos o instrucciones del dueño", () => {
    expect(() => commercialGuideContent("", {})).toThrow();
    expect(() => commercialGuideContent("Guía", { instructions: "x".repeat(8000) })).toThrow(/límite/);
  });
});
