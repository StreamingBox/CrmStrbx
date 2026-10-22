/** El transporte elegido para el único canal WhatsApp de esta instancia. */
export function whatsappTransport(): "meta" | "web" {
  // Mantener el valor por defecto en `meta` cuando los módulos puros se
  // prueban sin un entorno completo. En producción Compose inyecta `web`.
  return process.env.WHATSAPP_TRANSPORT === "web" ? "web" : "meta";
}

export function usesWhatsappWeb(): boolean {
  return whatsappTransport() === "web";
}
