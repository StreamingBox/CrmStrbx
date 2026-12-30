import { describe, expect, it } from "vitest";
import { whatsappStatusAccountIdsSchema } from "@/server/whatsapp-status-validation";

describe("líneas habilitadas para publicar estados", () => {
  it("acepta líneas Chromium, sin Chromium y el ID histórico conservado", () => {
    expect(whatsappStatusAccountIdsSchema.parse([
      "waweb_0uglu2c231kfoem3gvgz",
      "waweb_o65tfyde442l18exdup7",
      "waweb_rust_pilot",
    ])).toHaveLength(3);
  });

  it("rechaza IDs ajenos y líneas duplicadas", () => {
    expect(whatsappStatusAccountIdsSchema.safeParse(["waweb_bad-id"]).success).toBe(false);
    expect(whatsappStatusAccountIdsSchema.safeParse([
      "waweb_rust_pilot",
      "waweb_rust_pilot",
    ]).success).toBe(false);
  });
});
