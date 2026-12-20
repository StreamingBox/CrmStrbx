import { describe, expect, it } from "vitest";
import { isInternalHandoffAnnouncement, isInternalQuickReplyShortcut, isUnconfirmedCommercialCorrection } from "@/lib/internal-handoff-copy";

describe("frases internas de escalado", () => {
  it.each([
    "Te paso con el dueño para resolver tu acceso.",
    "Entendido, pasa al dueño para revisar tu cuenta.",
    "Te voy a pasar con alguien del equipo.",
    "Perfecto, te paso con una persona para confirmar la compra.",
    "El equipo se pondrá en contacto contigo.",
    "El dueño te va a ayudar con eso.",
    "El propietario te ayudará con eso.",
    "Voy a revisar tu caso con el propietario.",
  ])("retiene el anuncio interno: %s", (text) => {
    expect(isInternalHandoffAnnouncement(text)).toBe(true);
  });

  it.each([
    "Te paso los datos de pago configurados.",
    "Te envío la información de la cuenta.",
    "El dueño de la cuenta confirmó la fecha.",
  ])("permite una respuesta que no anuncia escalado: %s", (text) => {
    expect(isInternalHandoffAnnouncement(text)).toBe(false);
  });
});

describe("atajos internos del CRM", () => {
  it.each(["/proceso", "Respuesta: /pago", "NETFLIX /netflix"])(
    "no trata el atajo como mensaje para el cliente: %s",
    (text) => expect(isInternalQuickReplyShortcut(text)).toBe(true)
  );

  it.each([
    "Te comparto el enlace https://strbx.com.co/pago para completar el paso.",
    "Te paso los datos de pago configurados.",
  ])("conserva texto normal y enlaces legítimos: %s", (text) => {
    expect(isInternalQuickReplyShortcut(text)).toBe(false);
  });
});

describe("correcciones comerciales internas", () => {
  it.each([
    "Antes de seguir, quiero corregir mi mensaje anterior: no puedo confirmar ese precio ni la garantía de Netflix, así que no los tomes como válidos por ahora.",
    "No te puedo asegurar la disponibilidad; no lo tomes como confirmado.",
    "Por aquí no puedo darte el proceso de compra.",
  ])("retiene la retractación para escalar sin exponerla: %s", (text) => {
    expect(isUnconfirmedCommercialCorrection(text)).toBe(true);
  });

  it.each([
    "Netflix tiene garantía completa por 30 días.",
    "Te comparto el proceso de compra aprobado.",
  ])("no marca una respuesta comercial normal como retractación: %s", (text) => {
    expect(isUnconfirmedCommercialCorrection(text)).toBe(false);
  });
});
