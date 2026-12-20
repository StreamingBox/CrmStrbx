import { describe, expect, it } from "vitest";
import {
  buildConversationLearningSample,
  CONVERSATION_LEARNING_LIMITS as limits,
  learningSamplesInput,
  selectConversationLearningSamples,
  type LearningMessage,
} from "@/lib/conversation-learning-sampling";
import { hasGroundedLearningEvidence } from "@/lib/learning-policy";

function message(id: string, text: string | null, overrides: Partial<LearningMessage> = {}): LearningMessage {
  return {
    id, text, direction: "in", origin: "operator", aiGenerated: false, status: "read",
    waTimestamp: null, createdAt: new Date("2026-11-10T12:00:00Z"), ...overrides,
  };
}
function candidate(conversationId: string, text: string, response: "human" | "auto" | "unanswered" = "unanswered", hour = 12) {
  const createdAt = new Date(`2026-11-10T${hour}:00:00Z`);
  return { conversationId, messages: [
    message("a", text, { createdAt }),
    ...(response === "unanswered" ? [] : [message("b", "Voy a revisar tu solicitud", {
      direction: "out", origin: response === "human" ? "manual" : "ai", createdAt,
    })]),
  ] };
}

describe("muestreo diario puro y diverso", () => {
  it("incluye temas y resultados escasos aunque abunden catálogos más recientes", () => {
    const candidates = [
      ...Array.from({ length: 90 }, (_, i) => candidate(`reciente-${i}`, "Qué precios tienen", "auto", 23)),
      candidate("soporte", "No puedo entrar a la plataforma", "human"),
      candidate("comprobante", "Ya pagué y tengo comprobante"),
      candidate("pago", "Cómo puedo pagar"),
      candidate("modalidad", "Funciona en mi televisor"),
      candidate("cantidad", "Quiero dos cuentas independientes"),
      candidate("duracion", "Cuánto sale por tres meses"),
      candidate("combo", "Qué combos manejan"),
      candidate("confianza", "Es confiable el servicio"),
      candidate("otro", "Quiero devolución por favor", "human"),
    ];
    const result = selectConversationLearningSamples(candidates);
    expect(result).toHaveLength(12);
    expect(new Set(result.map((sample) => sample.topic))).toEqual(new Set([
      "catalogo", "soporte", "pago_realizado", "pago", "modalidad", "cantidad", "duracion", "combo", "confianza", "otros",
    ]));
    expect(new Set(result.map((sample) => sample.outcome))).toEqual(new Set(["human", "auto", "unanswered"]));
    expect(result.some((sample) => sample.evidence !== null)).toBe(true);
  });

  it("es reproducible al reordenar candidatos o cambiar solo su recencia y no muta entradas", () => {
    const candidates = Array.from({ length: 30 }, (_, i) => candidate(`chat-${i}`, "Qué precios tienen", i % 2 ? "human" : "auto"));
    const snapshot = structuredClone(candidates);
    const first = selectConversationLearningSamples(candidates);
    expect(selectConversationLearningSamples(candidates.toReversed())).toEqual(first);
    const changedDates = candidates.map((item, index) => ({
      ...item, messages: item.messages.map((row) => ({ ...row, createdAt: new Date(1000 * index) })),
    }));
    expect(selectConversationLearningSamples(changedDates)).toEqual(first);
    expect(candidates).toEqual(snapshot);
    expect(new Set(first.map((sample) => sample.conversationId)).size).toBe(12);
  });

  it("no fabrica evidencia ni dueño para consultas automáticas o sin respuesta", () => {
    for (const outcome of ["auto", "unanswered"] as const) {
      const item = candidate(outcome, "Quiero devolución por favor", outcome);
      const sample = buildConversationLearningSample(item.conversationId, item.messages)!;
      expect(sample).toMatchObject({ outcome, evidence: null });
      expect(sample.turns.some((turn) => turn.role === "dueño")).toBe(false);
      const input = learningSamplesInput([sample]);
      expect(input[0]?.evidence).toBeNull();
      expect(hasGroundedLearningEvidence({ triggerPhrases: ["quiero devolución"], examples: [] })).toBe(false);
    }
  });

  it.each([
    { origin: "template" as const, aiGenerated: false },
    { origin: "operator" as const, aiGenerated: true },
    { origin: "ai" as const, aiGenerated: false },
  ])("una respuesta $origin con aiGenerated=$aiGenerated no acredita al dueño", (overrides) => {
    const sample = buildConversationLearningSample("chat", [
      message("a", "Quiero devolución por favor"),
      message("b", "Lo reviso con administración", { direction: "out", ...overrides }),
    ]);
    expect(sample).toMatchObject({ outcome: "auto", evidence: null });
  });

  it.each(["failed", "pending"] as const)("un saliente %s no es una respuesta real", (status) => {
    expect(buildConversationLearningSample("chat", [
      message("a", "Quiero devolución por favor"),
      message("b", "Voy a revisar el caso", { direction: "out", status }),
    ])).toMatchObject({ outcome: "unanswered", evidence: null });
  });

  it("no usa recordatorios ni automatizaciones como evidencia de respuesta humana", () => {
    const sample = buildConversationLearningSample("chat", [
      message("a", "Quiero renovar mi cuenta"),
      message("b", "Te recordamos que vence tu cuenta", {
        direction: "out", origin: "automation", status: "sent",
      }),
    ])!;
    expect(sample.outcome).toBe("unanswered");
    expect(sample.evidence).toBeNull();
    expect(sample.turns.map((turn) => turn.role)).toEqual(["cliente"]);
  });

  it("conserva la evidencia humana anterior y el turno final pendiente dentro de ocho turnos", () => {
    const messages = [
      message("00", "Quiero devolución por favor"),
      message("01", "Lo reviso con administración", { direction: "out", origin: "manual" }),
      ...Array.from({ length: 15 }, (_, i) => message(`a${String(i).padStart(2, "0")}`, "Seguimos revisando la solicitud", { direction: "out", origin: "ai" })),
      message("zz", "Todavía espero una respuesta"),
    ];
    const sample = buildConversationLearningSample("chat", messages.toReversed())!;
    expect(sample.turns).toHaveLength(8);
    expect(sample.turns.at(-1)).toEqual({ role: "cliente", text: "Todavía espero una respuesta" });
    expect(sample.outcome).toBe("unanswered");
    expect(sample.evidence).toEqual({ customer: "Quiero devolución por favor", owner: "Lo reviso con administración" });
    expect(sample.turns.slice(0, 2).map((turn) => turn.text)).toEqual(Object.values(sample.evidence!));
    expect(hasGroundedLearningEvidence({ triggerPhrases: ["quiero devolución"], examples: [sample.evidence!] })).toBe(true);
  });

  it("una entrega ocultada no sustenta reglas ni se asocia al cliente equivocado", () => {
    const sample = buildConversationLearningSample("chat", [
      message("a", "Quiero devolución por favor"),
      message("b", "Usuario: demo Clave: demo-pass", { direction: "out" }),
      message("c", "access_token=demo-not-real"),
      message("d", "Voy a revisar tu solicitud", { direction: "out" }),
    ])!;
    expect(sample.evidence).toBeNull();
    expect(JSON.stringify(learningSamplesInput([sample]))).not.toContain("demo");
    expect(hasGroundedLearningEvidence({ triggerPhrases: ["quiero devolución"], examples: sample.evidence ? [sample.evidence] : [] })).toBe(false);
  });

  it("usa timestamp de WhatsApp y solo conserva cuarenta mensajes finales por chat", () => {
    const messages = [
      message("a", "Quiero devolución por favor", { waTimestamp: new Date("2026-11-10T06:00:00Z") }),
      message("b", "Lo reviso con administración", { direction: "out", waTimestamp: new Date("2026-11-10T06:01:00Z") }),
      ...Array.from({ length: 45 }, (_, i) => message(`m${i}`, `Consulta sobre precios ${i}`, {
        waTimestamp: new Date(Date.parse("2026-11-10T20:00:00Z") + i * 1000),
        createdAt: new Date("2026-11-11T02:00:00Z"),
      })),
    ];
    const sample = buildConversationLearningSample("chat", messages.toReversed())!;
    expect(sample.turns.at(-1)?.text).toBe("Consulta sobre precios 44");
    expect(sample.evidence).toBeNull();
    expect(sample.turns.some((turn) => turn.text.includes("devolución"))).toBe(false);
  });

  it("acota el JSON real incluso con escapes y excluye identificadores locales", () => {
    const candidates = Array.from({ length: 30 }, (_, i) => ({
      conversationId: `identidad-privada-${i}`,
      messages: Array.from({ length: 12 }, (_, j) => message(`m${j}`, 'Consulta " \\ '.repeat(100))),
    }));
    const samples = selectConversationLearningSamples(candidates);
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.length).toBeLessThanOrEqual(12);
    const input = JSON.stringify(learningSamplesInput(samples));
    expect(input.length).toBeLessThanOrEqual(limits.inputCharacters);
    expect(input).not.toContain("identidad-privada");
    expect(input).not.toContain("2026-");
    expect(samples.every((sample) => sample.turns.length <= 8 && sample.turns.every((turn) => turn.text.length <= 320))).toBe(true);
  });

  it("no selecciona chats vacíos ni salientes sin una consulta del cliente", () => {
    expect(buildConversationLearningSample("vacío", [message("a", null), message("b", "  ")])).toBeNull();
    expect(buildConversationLearningSample("solo-dueño", [message("a", "Te puedo ayudar", { direction: "out" })])).toBeNull();
    expect(selectConversationLearningSamples([])).toEqual([]);
  });
});
