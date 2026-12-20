import { describe, expect, it } from "vitest";
import {
  addDaysToDateOnly,
  bogotaDateOnly,
  bogotaReminderHour,
  isReminderSendTime,
  saleReminderDates,
  saleReminderDatesForExpiry,
} from "@/server/sales-reminders/dates";

describe("fechas de recordatorios de venta", () => {
  it("usa el día calendario de Bogotá para calcular el vencimiento", () => {
    const sale = new Date("2026-10-25T03:00:00.000Z"); // 24 oct, 10 p. m. en Bogotá
    expect(bogotaDateOnly(sale)).toBe("2026-10-24");
    expect(saleReminderDates(sale, 30)).toEqual({
      soldOn: "2026-10-24",
      expiresOn: "2026-11-23",
      remindOn: "2026-11-20",
    });
  });

  it("avisa en la fecha de vencimiento para planes de tres días o menos", () => {
    expect(saleReminderDates(new Date("2026-10-24T15:00:00.000Z"), 3)).toEqual({
      soldOn: "2026-10-24",
      expiresOn: "2026-10-27",
      remindOn: "2026-10-27",
    });
  });

  it("usa la fecha confirmada por Streaming Box al renovar", () => {
    expect(saleReminderDatesForExpiry(new Date("2026-11-24T15:00:00.000Z"), 30, "2026-12-24")).toEqual({
      soldOn: "2026-11-24",
      expiresOn: "2026-12-24",
      remindOn: "2026-12-21",
    });
  });

  it("maneja cambios de mes y años bisiestos", () => {
    expect(addDaysToDateOnly("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDaysToDateOnly("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("solo permite enviar entre las 10 a. m. y las 6 p. m. de Bogotá", () => {
    expect(bogotaReminderHour(new Date("2026-10-24T15:00:00.000Z"))).toBe(10);
    expect(isReminderSendTime(
      new Date("2026-11-20T15:00:00.000Z"),
      "2026-11-20",
      "2026-11-23"
    )).toBe(true);
    expect(isReminderSendTime(
      new Date("2026-11-20T14:00:00.000Z"),
      "2026-11-20",
      "2026-11-23"
    )).toBe(false);
    expect(isReminderSendTime(
      new Date("2026-11-23T15:00:00.000Z"),
      "2026-11-20",
      "2026-11-23"
    )).toBe(true);
    expect(isReminderSendTime(
      new Date("2026-11-24T15:00:00.000Z"),
      "2026-11-20",
      "2026-11-23"
    )).toBe(false);
  });

  it("rechaza fechas calendario que no existen", () => {
    expect(() => addDaysToDateOnly("2026-02-31", 0)).toThrow("Fecha calendario inválida");
  });
});
