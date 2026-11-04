import { apiRequest, StreamingBoxApiError } from "@/lib/streaming-box-sales/api";

export type SupportTicket = {
  id: number;
  ticketCode: string;
  subscriptionId: number;
  platformName: string;
  status: string;
  observation: string;
  resolutionType: string | null;
  resolutionMessage: string;
  newAccountId: number | null;
  createdAt: string;
};

export function supportSubscriptionId(raw: string): number {
  const clean = raw.trim().replace(/^#/, "");
  const id = Number(clean);
  if (!/^\d{1,10}$/.test(clean) || !Number.isSafeInteger(id) || id <= 0 || id > 2_147_483_647) {
    throw new StreamingBoxApiError("Escribe el ID numérico de la cuenta que aparece en la entrega.");
  }
  return id;
}

export function validateSupportEvidence(file: Pick<File, "size" | "type">): void {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new StreamingBoxApiError("Adjunta una foto JPG, PNG o WEBP del error.");
  }
  if (file.size <= 0 || file.size > 6 * 1024 * 1024) {
    throw new StreamingBoxApiError("La foto debe pesar entre 1 byte y 6 MB.");
  }
}

/** Solo una resolución confirmada como reemplazo contiene una entrega elegible. */
export function replacementMessage(ticket: Pick<SupportTicket, "status" | "resolutionType" | "resolutionMessage" | "newAccountId">): string | null {
  if (ticket.status !== "resolved" || ticket.resolutionType !== "replaced" ||
      !Number.isSafeInteger(ticket.newAccountId) || Number(ticket.newAccountId) <= 0) return null;
  const text = ticket.resolutionMessage?.trim();
  return text && text.length <= 20_000 ? text : null;
}

export function createSupportTicket(rawId: string, observation: string, evidence: File) {
  const id = supportSubscriptionId(rawId);
  const text = observation.trim();
  if (text.length < 10 || text.length > 2000) {
    throw new StreamingBoxApiError("Describe el problema con entre 10 y 2000 caracteres.");
  }
  validateSupportEvidence(evidence);
  const form = new FormData();
  form.append("subscriptionId", String(id));
  form.append("observation", text);
  form.append("evidence", evidence);
  // No refresh/replay de esta escritura: podría haber reemplazado la cuenta.
  return apiRequest<{ ok: boolean; ticket: SupportTicket; autoResolved: boolean; autoNoStock: boolean }>(
    "/support/tickets", { method: "POST", body: form, signal: AbortSignal.timeout(60_000) }, false
  );
}

export async function listSupportTickets(page = 1, subscriptionId?: number) {
  if (subscriptionId) {
    const result = await apiRequest<{ tickets: SupportTicket[] }>(
      `/admin/support-tickets?${new URLSearchParams({ status: "all", q: String(subscriptionId) })}`, { signal: AbortSignal.timeout(20_000) }
    );
    const tickets = result.tickets.filter((ticket) => Number(ticket.subscriptionId) === subscriptionId);
    return { tickets: tickets.slice((page - 1) * 5, page * 5), total: tickets.length,
      openCount: tickets.filter((ticket) => ticket.status !== "resolved").length };
  }
  return apiRequest<{ tickets: SupportTicket[]; total: number; openCount: number }>(
    `/support/tickets?${new URLSearchParams({ limit: "5", offset: String((page - 1) * 5) })}`, { signal: AbortSignal.timeout(20_000) }
  );
}
