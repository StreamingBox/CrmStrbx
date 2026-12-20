/**
 * Anuncios de escalado que son información interna y no deben llegar al chat.
 * Se normaliza el acento para cubrir "dueño" y "dueno" por igual.
 */
export function isInternalHandoffAnnouncement(text: string): boolean {
  const normalized = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-CO");

  const announcesTransfer =
    /\b(?:te\s+)?(?:(?:lo|la|se\s+lo)\s+)?(?:(?:voy|vamos)\s+a\s+)?(?:paso|pasa|pasar|pasamos|pasan|derivo|deriva|derivar|derivamos|escalo|escala|escalar|escalamos|comunico|comunicar|comunicarte|transfiero|transferir|pongo|ponemos|reporto|reportar|canalizo|canalizar|remito|remitir|envio|enviar)\b.{0,70}\b(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b/.test(
      normalized
    );

  const promisesFollowUp =
    /\b(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b.{0,70}\b(?:te\s+)?(?:(?:va|van|vaya|vayan)\s+a\s+)?(?:atendera|atender|ayudara|ayudar|contactara|contactar|escribira|escribir|llamara|llamar|resolvera|resolver|revisara|revisar|respondera|responder|se\s+pondra\s+en\s+contacto|se\s+comunicara)\b/.test(
      normalized
    );

  const promisesInternalReview =
    /\b(?:voy|vamos)\s+a\s+(?:revisar|validar|consultar|confirmar|verificar)\b.{0,60}\b(?:con|al|a)\s+(?:el\s+)?(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b/.test(
      normalized
    );

  const recordsForOwnerReview =
    /\b(?:lo|la|eso|tu caso|tu solicitud)\s+(?:dejo|deje|dejamos|dejan|anoto|anote|anotamos|registro|registre|registramos)\b.{0,120}\b(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b/.test(
      normalized
    );

  const promisesOwnerReview =
    /\b(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b.{0,80}\b(?:lo\s+)?(?:revise|revisar|verifique|verificar|valide|validar|resuelva|resolver|atienda|atender|mire|mirar|analice|analizar)\b|\b(?:dejo|deje|dejamos|anoto|anote|registre)\b.{0,100}\b(?:anotado|registrado|nota)\b.{0,100}\b(?:para que|al|a)\b.{0,60}\b(?:dueno|propietario|equipo|persona|alguien|asesor(?:a)?)\b/.test(
      normalized
    );

  return (
    announcesTransfer ||
    promisesFollowUp ||
    promisesInternalReview ||
    recordsForOwnerReview ||
    promisesOwnerReview
  );
}

/** Retiene retractaciones comerciales para escalar el chat sin exponerlas. */
export function isUnconfirmedCommercialCorrection(text: string): boolean {
  const normalized = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-CO");

  return /\bno (?:te )?puedo (?:confirmar|asegurar|garantizar|validar)\b.{0,160}\b(?:precio|valor|tarifa|garantia|disponibilidad|stock|oferta|producto)\b|\bno (?:lo|la|los|las) tomes? como (?:valido|validos|confirmado|confirmados)\b|\bno puedo darte (?:el )?(?:proceso|precio|valor|garantia|disponibilidad)\b|\b(?:quiero|debo) corregir (?:mi )?(?:mensaje|respuesta|oferta) anterior\b/i.test(normalized);
}

const INTERNAL_SHORTCUT =
  /(?:^|\s)\/(?:proceso|pago|nequi|saludo|netflix|disney|prime|spotify|max|paramount|crunchyroll|youtube|apple_tv|iptv|canva|capcut|chatgpt|notion|directv|gemini)\b/i;

/** Los atajos del CRM son comandos internos, no texto para WhatsApp. */
export function isInternalQuickReplyShortcut(text: string): boolean {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, "");
  return INTERNAL_SHORTCUT.test(withoutUrls);
}
