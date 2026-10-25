import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { after } from "next/server";
import { getAuthSession, getSessionOrNull } from "@/lib/auth/session";
import { normalizeThemePreference, THEME_COOKIE } from "@/lib/theme";
import { getBranding } from "@/server/branding";
import { AppShell } from "@/components/app-shell";
import { NavigationCacheProvider } from "@/components/navigation-cache";
import { resolveCommit } from "@/lib/version";
import { agendaEnabled } from "@/server/agenda/flag";
import { enabledChannels } from "@/server/channels/enabled";
import { navKicker } from "@/lib/channels";
import { avisoIaDe } from "@/server/ai/aviso";
import { AvisoIaBanner } from "@/components/avisos/aviso-ia";
import { resumeWhatsappForNavigation } from "@/server/whatsapp-web/auto-resume";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  after(async () => {
    try {
      await resumeWhatsappForNavigation(session.organizationId);
    } catch {
      console.error("[whatsapp-web] no se pudo revisar la reanudación de sesiones");
    }
  });
  const [branding, authSession, cookieStore, aviso] = await Promise.all([
    getBranding(session.organizationId),
    getAuthSession(),
    cookies(),
    avisoIaDe(session.organizationId),
  ]);
  const theme = normalizeThemePreference(
    cookieStore.get(THEME_COOKIE)?.value
  );
  // El agente encendido y sin con qué pensar se ve desde fuera igual que un
  // bot roto. Se resuelve en el servidor y en el layout para que se vea desde
  // CUALQUIER pantalla, no solo desde el panel de un contacto (#85).
  return (
    <NavigationCacheProvider key={`${session.userId}:${session.organizationId}`}>
      <AppShell
        branding={branding}
        userName={authSession?.user.name ?? "Usuario"}
        role={session.role}
        theme={theme}
        // Se resuelve aquí, en el servidor: el cliente no ve `SOURCE_COMMIT`.
        // Baja con su procedencia, para que la insignia no presente como
        // verificado un commit que no salió del build (#50).
        commit={resolveCommit()}
        // Los módulos opcionales y canales se deciden en el servidor.
        agenda={agendaEnabled()}
        streamingBoxSales={streamingBoxSalesEnabled()}
        kicker={navKicker([...enabledChannels()])}
        aviso={<AvisoIaBanner aviso={aviso} />}
      >
        {children}
      </AppShell>
    </NavigationCacheProvider>
  );
}
