import { apiError, withAuth } from "@/lib/api";
import { getConversation, listMessages } from "@/server/inbox/queries";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const mediaLabels: Record<string, string> = {
  image: "Imagen",
  video: "Video",
  audio: "Audio",
  document: "Documento",
  sticker: "Sticker",
  location: "Ubicación",
  contacts: "Contacto",
};

function fileSafeName(value: string) {
  return value.normalize("NFKC").replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "contacto";
}

export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const conversation = await getConversation(session.organizationId, id);
  if (!conversation) return apiError(404, "not_found", "Conversación no encontrada");

  const messages = await listMessages(session.organizationId, id);
  const formatDate = new Intl.DateTimeFormat("es-CO", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Bogota",
  });
  const lines = messages.map(({ message, media }) => {
    const sender = message.direction === "in"
      ? message.senderName || conversation.contact.name || "Cliente"
      : message.aiGenerated ? "Agente IA" : "Tú";
    const parts: string[] = [];
    if (message.replyToText) parts.push(`Responde a: ${message.replyToText}`);
    if (message.text?.trim()) parts.push(message.text.trim());
    if (media) {
      const label = mediaLabels[media.kind] ?? "Archivo";
      const name = media.fileName ? `: ${media.fileName}` : "";
      const caption = media.caption ? ` — ${media.caption}` : "";
      parts.push(`[${label}${name}${caption}]`);
    }
    if (parts.length === 0) parts.push(`[Mensaje ${message.type}]`);
    if (message.status === "failed") parts.push("[No enviado]");
    return `[${formatDate.format(message.waTimestamp ?? message.createdAt)}] ${sender}: ${parts.join("\n")}`;
  });
  const filename = `conversacion-${fileSafeName(conversation.contact.name || "contacto")}.txt`;
  const body = [
    `Conversación con ${conversation.contact.name || "Contacto"}`,
    `Canal: ${conversation.conversation.channel}`,
    `Exportada: ${formatDate.format(new Date())} (hora de Colombia)`,
    "Los adjuntos se representan con su tipo y nombre; los archivos no se incluyen en este TXT.",
    "",
    ...lines,
    "",
  ].join("\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
});
