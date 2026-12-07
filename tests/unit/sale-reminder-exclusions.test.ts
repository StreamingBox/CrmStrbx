import { describe, expect, it } from "vitest";
import { isSaleReminderExcluded } from "@/server/sales-reminders/exclusions";

describe("exclusiones de recordatorios de venta", () => {
  it("excluye CapCut Pro para un dispositivo con variaciones de formato", () => {
    expect(isSaleReminderExcluded("CapCut Pro - (1 Dispositivo)")).toBe(true);
    expect(isSaleReminderExcluded("CAPCUT PRO (1 dispositivo) mensual")).toBe(true);
  });

  it("no excluye otras variantes de CapCut", () => {
    expect(isSaleReminderExcluded("CapCut Pro - 2 Dispositivos")).toBe(false);
    expect(isSaleReminderExcluded("CapCut Pro - 1 año")).toBe(false);
  });
});
