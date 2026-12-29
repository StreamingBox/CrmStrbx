import { WhatsappWebWizard } from "@/components/settings/whatsapp-web-wizard";
import { WhatsappRustPilot } from "@/components/settings/whatsapp-rust-pilot";
import { WhatsappStatusPublisher } from "@/components/settings/whatsapp-status-publisher";
import { whatsappRustEnabled } from "@/server/whatsapp-rust/client";

export const dynamic = "force-dynamic";

export default function WhatsappSettingsPage() {
  return <>
    <WhatsappStatusPublisher />
    {whatsappRustEnabled() ? <WhatsappRustPilot /> : null}
    <WhatsappWebWizard />
  </>;
}
