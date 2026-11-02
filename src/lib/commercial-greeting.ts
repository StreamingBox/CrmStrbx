const COLOMBIA_TIME_ZONE = "America/Bogota";

/** Saludo comercial según la hora de Colombia: 05–11, 12–18 y 19–04. */
export function saludoComercialActual(now = new Date()): string {
  const hourPart = new Intl.DateTimeFormat("en-US", {
    timeZone: COLOMBIA_TIME_ZONE,
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now).find((part) => part.type === "hour");
  const hour = Number(hourPart?.value);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return "Buenas tardes";
  if (hour >= 5 && hour < 12) return "Buenos días";
  if (hour >= 12 && hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** Detecta un saludo en los mensajes entrantes aún no atendidos. */
export function clienteSaludo(text: string | null | undefined): boolean {
  if (!text) return false;
  const normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /^\s*(?:hola\b|saludos\b|buenas\b|buenos?\s+dias?\b)/.test(normalized);
}

/** Anteponer un único saludo horario, conservando intacta la respuesta aprobada. */
export function anteponerSaludoComercial(text: string, now = new Date()): string {
  const greeting = saludoComercialActual(now);
  const content = text.trim().replace(
    /^(?:\s*[¡¿]?\s*(?:hola|saludos|buenas(?:\s+(?:dias?|tardes|noches))?|buenos\s+dias?)[\s,!.:;—-]*)+/iu,
    "",
  ).trim();
  return content ? `¡${greeting}! ${content}` : `¡${greeting}!`;
}
