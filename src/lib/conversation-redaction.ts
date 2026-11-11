/** Evidencia de aprendizaje: excluye entregas y secretos antes de salir del CRM. */
export function redactConversationText(value: string, maxLength = 320): string {
  const text = value.trim();
  if (/^(?:data:[^;,\s]+;base64,|data:(?:image|audio|video)\/|\/9j\/|iVBORw0KGgo|UklGR)/i.test(text)
    || (text.length > 300 && text.split(/\s+/).every((part) => /^[A-Za-z0-9+/=]{60,}$/.test(part)))) return "[contenido de archivo oculto]";
  if (/\b(?:contrase[ñn]a|password|passwd|clave|usuario|user(?:name)?|(?:api|access|secret|client|license)[ _-]?key|client[ _-]?secret|licencia|(?:access|refresh|id|auth|session)[ _-]?token|token|secret[oa]?|authorization|access|login)["'*_\s]*[:=]/i.test(text)
    || /orden:\s*ORD-|pedido m[uú]ltiple/i.test(text)) return "[mensaje con datos de acceso ocultado]";
  return text
    .replace(/https?:\/\/\S+/gi, "[enlace]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[correo]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "[dato de acceso oculto]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?/g, "[dato de acceso oculto]")
    .replace(/\b(?:sk|ghp|github_pat)[_-][A-Za-z0-9_-]+/gi, "[dato de acceso oculto]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[dato de acceso oculto]")
    // Tokens cortos también aparecen sueltos o dentro de una frase. Evita
    // tratar resoluciones y nombres habituales del producto como contraseñas.
    .replace(/(?<![\p{L}\p{N}])[A-Za-z0-9_@#$%&*+=!-]{4,}(?![\p{L}\p{N}])/gu, (token) => {
      if (/^(?:\d{3,4}p|[48]k|(?:chat)?gpt-?\d(?:[.-]\d+)?)$/i.test(token)) return token;
      return /[A-Za-z]/.test(token) && (/\d/.test(token) || /[A-Za-z0-9][@#$%&*+=_][A-Za-z0-9]/.test(token))
        ? "[dato de acceso oculto]" : token;
    })
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, (match) => match.replace(/\D/g, "").length >= 9 ? "[teléfono]" : match)
    .replace(/\b(?:contrase[ñn]a|password|passwd|clave|pin|c[oó]digo|token|usuario)\s*(?::|=|\bes\b)\s*([^\s,;.!?]+)/gi, (match, value: string) => {
      // «La clave es que…», «el código es incorrecto» y consultas similares
      // siguen siendo lenguaje útil para observar soporte.
      const word = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      return value.startsWith("[") || /^(?:no|si|asi|que|la|el|lo|las|los|un|una|de|del|para|por|con|muy|mas|menos|igual|mism[oa]|nuev[oa]|larg[oa]|cort[oa]|diferente|incorrect[oa]|correct[oa]|invalid[oa]|errone[oa]|temporal|segur[oa]|necesari[oa]|opcional|obligatori[oa]|vencid[oa]|expirad[oa])$/i.test(word)
        ? match : "[dato de acceso oculto]";
    })
    .replace(/\b\d{4,}\b/g, "[número]")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+/g, " ").trim().slice(0, maxLength);
}
