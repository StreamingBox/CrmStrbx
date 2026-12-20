import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Conserva los enlaces viejos, pero vuelve a la Bandeja. */
export default function OnboardingPage() {
  redirect("/inbox");
}
