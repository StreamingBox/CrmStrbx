import { redirect } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { ConversationLearningClient } from "@/components/conversation-learning/conversation-learning-client";

export const dynamic = "force-dynamic";

export default async function ConversationLearningPage() {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canConfigure(session.role)) redirect("/inbox");
  return <ConversationLearningClient />;
}
