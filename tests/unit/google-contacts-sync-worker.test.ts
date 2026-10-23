import { describe, expect, it } from "vitest";
import { googleContactsNextPollDelay } from "@/server/google-contacts/sync";

describe("reanudación del worker de Google Contacts", () => {
  const now = Date.UTC(2026, 9, 23, 12, 0);

  it("vuelve pronto mientras quedan contactos pendientes", () => {
    expect(googleContactsNextPollDelay([
      { status: "pending", retryAt: null },
    ], now)).toBe(15_000);
  });

  it("espera hasta el próximo reintento guardado", () => {
    expect(googleContactsNextPollDelay([
      { status: "error", retryAt: new Date(now + 5 * 60_000) },
    ], now)).toBe(5 * 60_000);
  });

  it("no espera una hora si el reintento ya venció o no tiene fecha", () => {
    expect(googleContactsNextPollDelay([
      { status: "error", retryAt: new Date(now - 1_000) },
    ], now)).toBe(1_000);
    expect(googleContactsNextPollDelay([
      { status: "error", retryAt: null },
    ], now)).toBe(1_000);
  });

  it("mantiene el chequeo horario cuando la cola está al día", () => {
    expect(googleContactsNextPollDelay([
      { status: "synced", retryAt: null },
      { status: "skipped", retryAt: null },
    ], now)).toBe(60 * 60 * 1_000);
    expect(googleContactsNextPollDelay([], now)).toBe(60 * 60 * 1_000);
  });
});
