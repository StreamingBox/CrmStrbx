import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { importApprovedPlatformPrices, listPlatformPrices, platformPriceInput, PlatformPriceError, savePlatformPrice } from "@/server/platform-prices/service";
import { automaticStockEnabled } from "@/server/platform-prices/inventory-stock";

export const dynamic = "force-dynamic";
export const GET = withAuth(async (session) => Response.json({ platforms: await listPlatformPrices(session.organizationId), automaticStock: automaticStockEnabled() }, { headers: { "cache-control": "no-store" } }));
export const PUT = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo el propietario o administrador puede configurar tarifas");
  const body = await parseBody(req, platformPriceInput);
  if (!body.ok) return body.response;
  try { return Response.json({ platform: await savePlatformPrice(session.organizationId, body.data) }); }
  catch (error) {
    if (error instanceof PlatformPriceError) return apiError(409, "platform_conflict", error.message);
    throw error;
  }
});
export const POST = withAuth(async (session) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo el propietario o administrador puede importar tarifas");
  return Response.json({ imported: await importApprovedPlatformPrices(session.organizationId) });
});
