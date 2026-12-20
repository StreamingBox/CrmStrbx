import { withAuth } from "@/lib/api";
import { handleStreamingBoxSaleOperation } from "@/server/streaming-box-sales/operation-http";

export const dynamic = "force-dynamic";

export const POST = withAuth((session, req: Request) => handleStreamingBoxSaleOperation(session, req, null));
