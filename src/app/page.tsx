import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** La Bandeja es la entrada del CRM; el onboarding ya no es un paso obligatorio. */
export default function Home() {
  redirect("/inbox");
}
