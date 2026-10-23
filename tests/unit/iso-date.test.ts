import { describe, expect, it } from "vitest";
import { isoDateOrNull } from "@/lib/iso-date";

describe("isoDateOrNull", () => {
  it("serializa fechas válidas", () => {
    expect(isoDateOrNull(new Date("2026-10-22T12:34:56.000Z"))).toBe(
      "2026-10-22T12:34:56.000Z"
    );
  });

  it("degrada fechas inválidas a null sin lanzar", () => {
    expect(isoDateOrNull(new Date(Number.NaN))).toBeNull();
  });

  it("conserva null cuando no hay fecha", () => {
    expect(isoDateOrNull(null)).toBeNull();
  });
});
