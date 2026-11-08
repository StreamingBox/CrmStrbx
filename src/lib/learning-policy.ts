/** Las propuestas aprendidas no pueden redefinir el árbol comercial fijo. */
const normalize = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const RESERVED = /\b(?:netflix|disney|prime|amazon|spotify|hbo|max|paramount|crunchyroll|chatgpt|nequi|daviplata|pago|pagos|llave|girar|cancelo|consigno|desactivad[oa]|soporte|ayuda|cuenta|contrasena|clave|codigo|acceso|entrar|ingresar|error|revendedor|renovar|reactivar)\b/;
const REDACTED = /\[(?:[^\]]*(?:ocult|telefono|correo|numero|enlace|nombre)[^\]]*)\]|\b(?:dato(?:s)? (?:de acceso )?ocult[oa]s?|contenido de archivo oculto|mensaje con datos de acceso ocultado)\b/;
const GENERIC = /^(?:cuanto (?:vale|cuesta)|que precio(?: tiene)?|precio|informacion|quiero informacion|necesito informacion|listado precios)$/;

export function safeLearningTrigger(value: string): string | null {
  const raw = normalize(value);
  if (REDACTED.test(raw) || RESERVED.test(raw)) return null;
  const phrase = value.replace(/[^\p{L}\p{N}\s'’-]/gu, " ").replace(/\s+/g, " ").trim();
  if (phrase.length < 4 || phrase.length > 100 || phrase.split(" ").length < 2 || /\d/.test(phrase) || GENERIC.test(normalize(phrase))) return null;
  return phrase;
}

export function safeLearningShortcut(shortcut: string): boolean {
  return !/(?:netflix|disney|prime|amazon|spotify|hbo|max|paramount|crunchyroll|chatgpt|nequi|daviplata|pago|proceso|soporte|ayuda|cuenta|contrasena|clave|codigo|acceso|revendedor|enlace|hogar|celular|cerrarsesion)/.test(normalize(shortcut));
}

export function safeLearningRule(rule: { triggerPhrases: string[]; action: string; quickReplyShortcut: string | null }): boolean {
  if (!rule.triggerPhrases.length || rule.triggerPhrases.some((phrase) => safeLearningTrigger(phrase) === null)) return false;
  if (rule.action === "handoff") return rule.quickReplyShortcut === null;
  if (rule.action !== "quick_reply" || !rule.quickReplyShortcut || !safeLearningShortcut(rule.quickReplyShortcut)) return false;
  return !/^combos?$/.test(normalize(rule.quickReplyShortcut))
    || rule.triggerPhrases.every((phrase) => /\bcombos?\b/.test(normalize(phrase)));
}

/** Un disparador exacto debe aparecer en evidencia legible, no en una entrega ocultada. */
export function hasGroundedLearningEvidence(rule: {
  triggerPhrases: string[]; examples: Array<{ customer: string; owner: string }>;
}): boolean {
  const comparable = (value: string) => normalize(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const examples = rule.examples.filter((example) =>
    example.customer.trim() && example.owner.trim()
    && !REDACTED.test(normalize(example.customer)) && !REDACTED.test(normalize(example.owner))
    && comparable(example.customer).split(" ").length >= 2
    && comparable(example.owner).split(" ").length >= 2
  );
  return rule.triggerPhrases.length > 0 && rule.triggerPhrases.every((trigger) =>
    examples.some((example) => ` ${comparable(example.customer)} `.includes(` ${comparable(trigger)} `))
  );
}
