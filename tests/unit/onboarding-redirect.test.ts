import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

import OnboardingPage from "@/app/(app)/onboarding/page";
import Home from "@/app/page";

describe("guía de inicio retirada", () => {
  it("la raíz abre el resumen del negocio", () => {
    expect(() => Home()).toThrow("redirect:/results");
  });

  it("un enlace antiguo a onboarding vuelve a la Bandeja", () => {
    expect(() => OnboardingPage()).toThrow("redirect:/inbox");
  });
});
