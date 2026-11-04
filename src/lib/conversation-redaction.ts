/** Evidencia de aprendizaje: excluye entregas y secretos antes de salir del CRM. */
export function redactConversationText(value: string, maxLength = 320): string {
  const text = value.trim();
  if (/^(?:data:(?:image|audio|video)\/|\/9j\/|iVBORw0KGgo|UklGR)/.test(text)
    || (text.length > 300 && /^[A-Za-z0-9+/=\s]+$/.test(text))) return "[contenido de archivo oculto]";
  if (/\b(?:contrase[ñn]a|password|passwd|clave|usuario|api[ _-]?key|license[ _-]?key|licencia|token|secret[oa]?)["'*_\s]*[:=]/i.test(text)
    || /orden:\s*ORD-|pedido m[uú]ltiple/i.test(text)) return "[mensaje con datos de acceso ocultado]";
  if (/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9_-]{4,12}$/.test(text)) return "[dato de acceso oculto]";
  return text
    .replace(/https?:\/\/\S+/gi, "[enlace]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[correo]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[dato de acceso oculto]")
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, (match) => match.replace(/\D/g, "").length >= 9 ? "[teléfono]" : match)
    .replace(/\b(?:contraseñ\w*|password|clave|pin|c[oó]digo)\s*(?::|=|es)?\s*[\w-]{4,}/gi, "[dato de acceso oculto]")
    .replace(/\b\d{4,}\b/g, "[número]")
    .replace(/[ \t]+/g, " ").trim().slice(0, maxLength);
}
