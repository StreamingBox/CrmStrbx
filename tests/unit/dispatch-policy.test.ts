import { describe, expect, it } from "vitest";
import { coalesceWindowMs, hayReintentoEnCurso, isClosingAcknowledgement, watchdogAction } from "@/server/dispatch/policy";

describe("agrupado adaptativo del turno", () => {
  it("conserva la espera normal para una consulta completa", () => {
    expect(coalesceWindowMs([{ type: "text", text: "Quiero renovar mi cuenta" }], 6000, 8000)).toBe(6000);
  });

  it("da unos segundos adicionales a mensajes breves, saludos, anuncios y adjuntos", () => {
    for (const message of [
      { type: "text", text: "Hola" },
      { type: "text", text: "Mira esto https://facebook.com/marketplace/item/1" },
      { type: "image", text: null },
    ]) {
      expect(coalesceWindowMs([message], 6000, 8000)).toBe(8000);
    }
  });

  it("no reduce una espera base configurada por encima del valor largo", () => {
    expect(coalesceWindowMs([{ type: "image", text: null }], 9000, 8000)).toBe(9000);
  });
});

describe("cierre breve para el watchdog", () => {
  it("considera agradecimientos y confirmaciones sencillas como cierre", () => {
    expect(isClosingAcknowledgement({ type: "text", text: "¡Muchas gracias!" }, false)).toBe(true);
    expect(isClosingAcknowledgement({ type: "text", text: "👍" }, false)).toBe(true);
  });

  it("deja que el agente responda cuando el mensaje anterior tenía una pregunta", () => {
    expect(isClosingAcknowledgement({ type: "text", text: "ok" }, true)).toBe(false);
  });

  it("no descarta mensajes vacíos ni adjuntos que requieren revisión", () => {
    expect(isClosingAcknowledgement({ type: "image", text: null }, false)).toBe(false);
    expect(isClosingAcknowledgement({ type: "text", text: "¿Cuánto cuesta?" }, false)).toBe(false);
  });
});

describe("protección de turnos entregados sin respuesta", () => {
  const eligible = {
    hasCorrelatedResponse: false,
    hasHumanControl: false,
    hasNewerInbound: false,
    hasNewerDispatch: false,
    isClosingAcknowledgement: false,
  };

  it("reintenta dos veces y luego pide atención humana", () => {
    expect(watchdogAction({ ...eligible, retryCount: 0 })).toBe("retry");
    expect(watchdogAction({ ...eligible, retryCount: 1 })).toBe("retry");
    expect(watchdogAction({ ...eligible, retryCount: 2 })).toBe("handoff");
  });

  it("espera a que termine un reintento ya encolado sin confundirlo con un turno nuevo", () => {
    expect(hayReintentoEnCurso("root", [{ id: "root:retry:1", watchdogRootId: "root" }])).toBe(true);
    expect(hayReintentoEnCurso("root", [{ id: "new", watchdogRootId: "new" }])).toBe(false);
  });

  it("no reintenta una respuesta ya enviada, una intervención humana o un turno superado", () => {
    expect(watchdogAction({ ...eligible, retryCount: 0, hasCorrelatedResponse: true })).toBe("responded");
    expect(watchdogAction({ ...eligible, retryCount: 0, hasHumanControl: true })).toBe("cancelled");
    expect(watchdogAction({ ...eligible, retryCount: 0, hasNewerInbound: true })).toBe("cancelled");
    expect(watchdogAction({ ...eligible, retryCount: 0, hasNewerDispatch: true })).toBe("cancelled");
    expect(watchdogAction({ ...eligible, retryCount: 0, isClosingAcknowledgement: true })).toBe("cancelled");
  });
});
