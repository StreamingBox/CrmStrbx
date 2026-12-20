import { withAuth } from "@/lib/api";
import { handleStreamingBoxSaleOperation } from "@/server/streaming-box-sales/operation-http";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const POST = withAuth(async (session, req: Request, ctx: Context) => {
  const { id } = await ctx.params;
  return handleStreamingBoxSaleOperation(session, req, id);
});
