import { describe, expect, it } from "vitest";
import { mysqlOffsetForTimezone } from "@/server/analytics/shared";

describe("fallback de zona horaria para MariaDB", () => {
  it("produce offsets numéricos para zonas IANA sin tablas de zona en la DB", () => {
    const date = new Date("2026-11-21T20:32:26.000Z");
    expect(mysqlOffsetForTimezone("America/Mexico_City", date)).toBe("-06:00");
    expect(mysqlOffsetForTimezone("America/Bogota", date)).toBe("-05:00");
  });
});
