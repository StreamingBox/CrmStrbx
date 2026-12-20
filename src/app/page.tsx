import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Resultados es el resumen inicial; la Bandeja permanece disponible en el menú. */
export default function Home() {
  redirect("/results");
}
