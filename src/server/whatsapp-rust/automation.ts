import { WHATSAPP_RUST_PILOT_ACCOUNT_ID } from "@/server/whatsapp-web/accounts";

/** Identifica solo los chats que el modo manual anterior apagó sin control humano. */
export function shouldEnableLegacyRustConversation(input: {
  accountId: string | null | undefined;
  aiEnabled: boolean;
  handoffAt: Date | null;
  contactAiPaused: boolean;
  isGroup: boolean;
  inboundTurn: boolean;
  lastExplicitControl: "paused" | "resumed" | null;
}): boolean {
  return input.inboundTurn &&
    input.accountId === WHATSAPP_RUST_PILOT_ACCOUNT_ID &&
    !input.isGroup &&
    !input.contactAiPaused &&
    !input.aiEnabled &&
    input.lastExplicitControl !== "paused" &&
    input.handoffAt === null;
}
