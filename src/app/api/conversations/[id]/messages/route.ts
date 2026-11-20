import {
  MAX_TEXT_CHARS_ANY_CHANNEL,
  TEXT_TOO_LONG_ANY_CHANNEL,
} from "@/server/channels/capabilities";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import {
  getConversation,
  listMessages,
  listMessagePage,
  listMessagePageAfter,
  listMessagePageAround,
} from "@/server/inbox/queries";
import { serializeMessage } from "@/server/inbox/ingest";
import { SendError, sendStructured, sendText } from "@/server/inbox/send";
import { authorizeNetflixTemporaryGuide } from "@/server/streaming-box-codes/delivery";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const GET = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const row = await getConversation(session.organizationId, id);
  if (!row) return apiError(404, "not_found", "Conversación no encontrada");

  const url = new URL(req.url);
  if (url.searchParams.has("limit")) {
    const query = z.object({
      limit: z.coerce.number().int().min(1).max(100),
      before: z.string().regex(/^[\w-]{1,64}$/).optional(),
      after: z.string().regex(/^[\w-]{1,64}$/).optional(),
      around: z.string().regex(/^[\w-]{1,64}$/).optional(),
    }).refine((value) => Number(Boolean(value.before)) + Number(Boolean(value.after)) + Number(Boolean(value.around)) <= 1)
      .safeParse({
        limit: url.searchParams.get("limit"),
        before: url.searchParams.get("before") ?? undefined,
        after: url.searchParams.get("after") ?? undefined,
        around: url.searchParams.get("around") ?? undefined,
      });
    if (!query.success) return apiError(422, "invalid_query", "Página de mensajes inválida");
    const page = query.data.around
      ? await listMessagePageAround(session.organizationId, id, query.data.limit, query.data.around)
      : query.data.after
        ? await listMessagePageAfter(session.organizationId, id, query.data.limit, query.data.after)
        : await listMessagePage(session.organizationId, id, query.data.limit, query.data.before);
    return Response.json({ messages: page.rows.map((r) => serializeMessage(r.message, r.media)),
      hasMore: "hasMore" in page ? page.hasMore : false,
      nextBefore: "nextBefore" in page ? page.nextBefore : null,
      hasNewer: "hasNewer" in page ? page.hasNewer : false,
      nextAfter: "nextAfter" in page ? page.nextAfter : null });
  }
  const sinceParam = url.searchParams.get("since");
  const since = sinceParam ? new Date(sinceParam) : undefined;
  const messages = await listMessages(
    session.organizationId,
    id,
    since && !Number.isNaN(since.getTime()) ? since : undefined
  );
  return Response.json({
    messages: messages.map((r) => serializeMessage(r.message, r.media)),
  });
});

// 008: además de texto, el body acepta ubicación y contactos (discriminado
// por `type`; sin `type` sigue siendo texto — compat con clientes previos).
const sendSchema = z.union([
  z.object({
    type: z.literal("text").optional(),
    // 022: el tope de aquí es el del canal que más admite; el de cada
    // canal lo comprueba el envío (`text_too_long`).
    text: z.string().trim().min(1).max(MAX_TEXT_CHARS_ANY_CHANNEL, TEXT_TOO_LONG_ANY_CHANNEL),
    replyToMessageId: z.string().trim().min(1).max(160).optional(),
  }),
  z.object({
    type: z.literal("location"),
    location: z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      name: z.string().trim().max(1000).optional(),
      address: z.string().trim().max(1000).optional(),
    }),
  }),
  z.object({
    type: z.literal("contacts"),
    contacts: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(200),
          phone: z.string().trim().min(5).max(30),
        })
      )
      .min(1)
      .max(5),
  }),
]);

const SEND_ERROR_STATUS: Record<SendError["code"], number> = {
  sandbox_violation: 403,
  not_connected: 409,
  reconnect_required: 409,
  window_closed: 409,
  message_limit: 409,
  text_too_long: 422,
  meta_error: 422,
  meta_unavailable: 503,
  whatsapp_web_error: 502,
  reply_unavailable: 409,
  upload_failed: 502,
};

export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, sendSchema);
  if (!body.ok) return body.response;

  try {
    const data = body.data;
    const result =
      "text" in data
        ? await sendText({
            conversationId: id,
            organizationId: session.organizationId,
            text: data.text,
            actorId: session.userId,
            replyToMessageId: data.replyToMessageId,
          })
        : data.type === "location"
          ? await sendStructured({
              conversationId: id,
              organizationId: session.organizationId,
              kind: "location",
              location: data.location,
            })
          : await sendStructured({
              conversationId: id,
              organizationId: session.organizationId,
              kind: "contacts",
              contacts: data.contacts,
            });
    if ("text" in data) {
      try {
        await authorizeNetflixTemporaryGuide(session.organizationId, id, session.userId, result.messageId, data.text);
      } catch {
        console.error("[netflix-code] No se pudo autorizar la guía temporal enviada.");
      }
    }
    return Response.json({ messageId: result.messageId });
  } catch (err) {
    if (err instanceof SendError) {
      return apiError(SEND_ERROR_STATUS[err.code], err.code, err.message);
    }
    throw err;
  }
});
