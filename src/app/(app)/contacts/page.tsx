import { ContactsClient } from "@/components/contacts/contacts-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { googleContactsEnabled } from "@/server/google-contacts/flag";
import { googleContactsRedirectUri } from "@/server/google-contacts/oauth";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const session = await getSessionOrNull();
  const showGoogleContacts = googleContactsEnabled() && canConfigure(session?.role);
  return (
    <ContactsClient
      googleContactsRedirectUri={showGoogleContacts ? googleContactsRedirectUri() : null}
    />
  );
}
