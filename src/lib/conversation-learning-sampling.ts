import { redactConversationText } from "@/lib/conversation-redaction";
import { hasGroundedLearningEvidence } from "@/lib/learning-policy";

/** Límites locales; nunca se amplía la lectura fuera del día solicitado. */
export const CONVERSATION_LEARNING_LIMITS = {
  candidates: 120,
  messagesPerConversation: 40,
  examples: 12,
  turns: 8,
  text: 320,
  inputCharacters: 36_000,
  quickReplies: 60,
} as const;

export type LearningMessage = {
  id: string;
  direction: "in" | "out";
  origin: "ai" | "operator" | "manual" | "template" | "automation";
  aiGenerated: boolean;
  status: "pending" | "sent" | "delivered" | "read" | "failed";
  text: string | null;
  waTimestamp: Date | null;
  createdAt: Date;
};
export type LearningEvidence = { customer: string; owner: string };
type CleanTurn = { role: "cliente" | "agente" | "dueño"; text: string };
type Outcome = "human" | "auto" | "unanswered";
type Topic = "soporte" | "pago_realizado" | "pago" | "catalogo" | "combo"
  | "cantidad" | "duracion" | "modalidad" | "confianza" | "otros";
export type LearningSample = {
  conversationId: string;
  topic: Topic;
  outcome: Outcome;
  turns: CleanTurn[];
  evidence: LearningEvidence | null;
};

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const timestamp = (row: LearningMessage) => (row.waTimestamp ?? row.createdAt).getTime();

/** Clasificación de muestreo, no reglas comerciales ni interpretación del modelo. */
function topicOf(text: string): Topic {
  const value = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(?:no (?:puedo|me deja|funciona)|error|soporte|desactivad[oa]|contrasena|clave|codigo|acceso)\b/.test(value)) return "soporte";
  if (/\b(?:ya (?:pague|consigne|transferi|te pague)|comprobante|pago realizado)\b/.test(value)) return "pago_realizado";
  if (/\b(?:pago|pagar|nequi|daviplata|transferencia|consignar)\b/.test(value)) return "pago";
  if (/\b(?:pantallas?|dispositivos?|modalidad|compatible|compatibilidad|televisor|contenido)\b/.test(value)) return "modalidad";
  if (/\b(?:\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+cuentas?\b/.test(value)) return "cantidad";
  if (/\b(?:\d+|dos|tres|seis|doce)\s+(?:dias?|mes(?:es)?|anos?)\b/.test(value)) return "duracion";
  if (/\b(?:combos?|paquetes?)\b/.test(value)) return "combo";
  if (/\b(?:confiable|confianza|estafa|seguro|referencias)\b/.test(value)) return "confianza";
  if (/\b(?:precio|precios|cuanto|catalogo|plataformas?|netflix|disney|hbo|max|hbomax|spotify|prime)\b/.test(value)) return "catalogo";
  return "otros";
}

/**
 * Recibe solo filas del día ya filtradas por el servicio. Conserva la cola y,
 * si existe, un par real y legible cliente/dueño dentro de esas mismas filas.
 * Una plantilla, un envío fallido o un texto ocultado nunca acreditan al dueño.
 */
export function buildConversationLearningSample(
  conversationId: string,
  messages: readonly LearningMessage[],
): LearningSample | null {
  const turns: CleanTurn[] = messages
    .filter((row) => row.origin !== "automation" && row.text?.trim() && (row.direction === "in" || ["sent", "delivered", "read"].includes(row.status)))
    .toSorted((a, b) => timestamp(a) - timestamp(b) || compare(a.id, b.id))
    .slice(-CONVERSATION_LEARNING_LIMITS.messagesPerConversation)
    .map((row) => ({
      role: row.direction === "in" ? "cliente"
        : !row.aiGenerated && (row.origin === "operator" || row.origin === "manual") ? "dueño" : "agente",
      text: redactConversationText(row.text ?? "", CONVERSATION_LEARNING_LIMITS.text),
    }));
  const lastCustomerIndex = turns.findLastIndex((turn) => turn.role === "cliente");
  if (lastCustomerIndex < 0) return null;
  const replies = turns.slice(lastCustomerIndex + 1);
  const outcome: Outcome = replies.some((turn) => turn.role === "dueño") ? "human"
    : replies.length ? "auto" : "unanswered";

  let customerIndex = -1;
  let evidence: LearningEvidence | null = null;
  let evidenceIndexes: number[] = [];
  for (const [index, turn] of turns.entries()) {
    if (turn.role === "cliente") customerIndex = index;
    if (turn.role !== "dueño" || customerIndex < 0) continue;
    const pair = { customer: turns[customerIndex]!.text, owner: turn.text };
    if (hasGroundedLearningEvidence({ triggerPhrases: [pair.customer], examples: [pair] })) {
      evidence = pair;
      evidenceIndexes = [customerIndex, index];
    }
  }
  const tailStart = Math.max(0, turns.length - CONVERSATION_LEARNING_LIMITS.turns);
  // Si la evidencia quedó fuera de la cola, reserva dos turnos para ella;
  // el último turno siempre sigue incluido y se respeta el orden cronológico.
  const indexes = evidenceIndexes.some((index) => index < tailStart)
    ? [...new Set([...evidenceIndexes, ...turns.map((_, index) => index).slice(-(CONVERSATION_LEARNING_LIMITS.turns - 2))])]
    : turns.map((_, index) => index).slice(-CONVERSATION_LEARNING_LIMITS.turns);
  return {
    conversationId, topic: topicOf(turns[lastCustomerIndex]!.text), outcome,
    turns: indexes.sort((a, b) => a - b).map((index) => turns[index]!), evidence,
  };
}

/** Solo índices locales: no salen IDs, fechas ni identidades del CRM. */
export function learningSamplesInput(samples: readonly LearningSample[]) {
  return samples.map((sample, id) => ({
    id, topic: sample.topic, outcome: sample.outcome,
    turns: sample.turns, evidence: sample.evidence,
  }));
}

/** Desempate reproducible sin fecha, azar, locale ni orden de entrada. */
function hash(value: string): number {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return result >>> 0;
}

/**
 * Diversidad por tema y por respuesta al último turno del cliente. La cobertura
 * es heurística y solo representa los candidatos leídos, no todo el negocio.
 * Se favorece además conservar evidencia humana sin inventarla para observaciones.
 */
export function selectConversationLearningSamples(
  candidates: readonly { conversationId: string; messages: readonly LearningMessage[] }[],
): LearningSample[] {
  const remaining = candidates
    .map((candidate) => buildConversationLearningSample(candidate.conversationId, candidate.messages))
    .filter((sample): sample is LearningSample => sample !== null)
    .sort((a, b) => hash(a.conversationId) - hash(b.conversationId) || compare(a.conversationId, b.conversationId));
  const selected: LearningSample[] = [];
  const topicCounts = new Map<Topic, number>();
  const outcomeCounts = new Map<Outcome, number>();
  const score = (sample: LearningSample) => {
    const topics = topicCounts.get(sample.topic) ?? 0;
    const outcomes = outcomeCounts.get(sample.outcome) ?? 0;
    return (topics === 0 ? 100 : 0) + (outcomes === 0 ? 100 : 0)
      + (sample.evidence && !selected.some((item) => item.evidence) ? 10 : 0) - topics - outcomes;
  };
  while (remaining.length && selected.length < CONVERSATION_LEARNING_LIMITS.examples) {
    remaining.sort((a, b) => score(b) - score(a));
    const sample = remaining.shift()!;
    if (selected.some((item) => item.conversationId === sample.conversationId)) continue;
    if (JSON.stringify(learningSamplesInput([...selected, sample])).length > CONVERSATION_LEARNING_LIMITS.inputCharacters) continue;
    selected.push(sample);
    topicCounts.set(sample.topic, (topicCounts.get(sample.topic) ?? 0) + 1);
    outcomeCounts.set(sample.outcome, (outcomeCounts.get(sample.outcome) ?? 0) + 1);
  }
  return selected;
}
