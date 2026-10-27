/**
 * Limita el despacho y el envío automático a una lista explícita de números
 * cuando está configurada. Sin lista se permite WhatsApp individual en todas
 * las líneas, pero nunca grupos ni otros canales.
 */
export type DestinoRespuestaAutomatica = {
  channel: string;
  phone: string | null;
  waIdentity: string;
  isGroup: boolean;
};

function soloDigitos(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || /^(bsuid:|ig:|fb:|tt:)/i.test(trimmed)) return null;

  const sinSufijo = trimmed.replace(/@c\.us$/i, "");
  if (!/^[+\d\s().-]+$/.test(sinSufijo)) return null;
  const digits = sinSufijo.replace(/\D/g, "");
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

/** Devuelve null cuando no hay restricción configurada. */
export function numerosPermitidosParaAutoRespuesta(
  raw = process.env.AGENT_AUTO_REPLY_ALLOWLIST
): string[] | null {
  if (!raw?.trim()) return null;
  return [...new Set(raw.split(",").map(soloDigitos).filter((n): n is string => n !== null))];
}

export function destinoPermitidoParaAutoRespuesta(
  destino: DestinoRespuestaAutomatica,
  raw = process.env.AGENT_AUTO_REPLY_ALLOWLIST
): boolean {
  const permitidos = numerosPermitidosParaAutoRespuesta(raw);
  if (destino.channel !== "whatsapp" || destino.isGroup) {
    return false;
  }
  if (permitidos === null) return true;
  if (permitidos.length === 0) return false;

  const candidatos = new Set(
    [soloDigitos(destino.phone), soloDigitos(destino.waIdentity)].filter(
      (n): n is string => n !== null
    )
  );
  return permitidos.some((numero) => candidatos.has(numero));
}
