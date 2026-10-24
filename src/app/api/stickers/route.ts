import { withAuth } from "@/lib/api";
import { importedStickerLibrary } from "@/server/whatsapp/stickers";

export const dynamic = "force-dynamic";
export const GET = withAuth(async (session) =>
  Response.json(await importedStickerLibrary(session.organizationId), {
    headers: { "Cache-Control": "private, no-store" },
  })
);
