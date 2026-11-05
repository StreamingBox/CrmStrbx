import {
  apiRequest,
  StreamingBoxApiError,
} from "@/lib/streaming-box-sales/api";

export type StreamingBoxCodeAction = "code" | "approve" | "temporary";

export type StreamingBoxCodeResult = {
  ok?: boolean;
  status?: string;
  message?: string;
  type?: string;
  platform?: string;
  orderNumber?: number | string;
  code?: string;
  expiresAt?: number;
  approvalUrl?: string;
};

/**
 * Consulta Códigos V3 con las cookies de la sesión de Streaming Box.
 * El API aplica su propia autorización, validación del pedido y límites.
 */
export function requestStreamingBoxCode(
  platformSlug: string,
  rawSubscriptionId: string,
  action: StreamingBoxCodeAction = "code"
): Promise<StreamingBoxCodeResult> {
  const subscriptionId = rawSubscriptionId.trim().replace(/^#/, "");
  if (!/^\d{1,12}$/.test(subscriptionId) || Number(subscriptionId) <= 0) {
    throw new StreamingBoxApiError("Escribe el ID numérico de la suscripción que aparece en el pedido.");
  }

  if (platformSlug === "youtube-premium-totp") {
    return apiRequest<Omit<StreamingBoxCodeResult, "ok" | "type" | "platform" | "orderNumber">>(
      `/orders/${Number(subscriptionId)}/totp`
    ).then((result) => ({
      ...result,
      ok: true,
      type: "totp",
      platform: "YouTube",
      orderNumber: Number(subscriptionId),
    }));
  }

  return apiRequest<StreamingBoxCodeResult>(
    `/codes/${encodeURIComponent(platformSlug)}/request`,
    {
      method: "POST",
      // requireAuth rechaza antes de ejecutar cualquier efecto de códigos.
      retryCodeAfterUnauthorized: true,
      body: JSON.stringify({ orderNumber: subscriptionId, action }),
    }
  );
}
