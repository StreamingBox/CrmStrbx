import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendText: vi.fn(), db: {} as Record<string, unknown>,
}));
vi.mock("@/lib/db", async (original) => {
  const real = await original<typeof import("@/lib/db")>();
  return { ...real, getDb: () => mocks.db };
});
vi.mock("@/server/inbox/send", () => ({
  sendText: mocks.sendText,
  SendError: class extends Error { constructor(readonly code: string, message: string) { super(message); } },
}));
import { handleSupportTicket } from "@/server/streaming-box-support/delivery";
import { SendError } from "@/server/inbox/send";

type Row = { status: string; conversationId: string; subscriptionId: number; newAccountId: number | null; messageId: string | null };
let stored: Row | null;
let chatExists: boolean;
const input = () => ({ organizationId: "org_test", conversationId: "cv_test", action: "deliver" as const,
  ticket: { id: 51, subscriptionId: 8147, status: "resolved", resolutionType: "replaced", newAccountId: 55, resolutionMessage: "Tu cuenta ha sido reemplazada por: datos de prueba" } });

describe("entrega única de reemplazos de soporte", () => {
  beforeEach(() => {
    stored = null; chatExists = true;
    mocks.sendText.mockReset().mockResolvedValue({ messageId: "msg_test" });
    // Adaptador de persistencia en memoria: el claim conserva la atomicidad de UPDATE.
    mocks.db.select = (fields?: unknown) => ({ from: () => {
      const query = { innerJoin: () => query, where: () => query, limit: async () => fields
        ? (chatExists ? [{ accountId: "wa_origin" }] : []) : stored ? [{ ...stored }] : [] };
      return query;
    } });
    mocks.db.insert = () => ({ values: (value: Row) => ({ onDuplicateKeyUpdate: async () => {
      if (!stored) stored = { ...value, status: "registered", newAccountId: null, messageId: null };
    } }) });
    mocks.db.update = () => ({ set: (patch: Partial<Row>) => ({ where: async () => {
      if (!stored) return [{ affectedRows: 0 }];
      if (patch.status === "sending" && !["registered", "failed"].includes(stored.status)) return [{ affectedRows: 0 }];
      Object.assign(stored, patch); return [{ affectedRows: 1 }];
    } }) });
  });
  it("registra pendientes sin enviar nada", async () => {
    await handleSupportTicket({ ...input(), action: "register", ticket: { ...input().ticket, status: "open", newAccountId: null } });
    expect(stored?.status).toBe("registered"); expect(mocks.sendText).not.toHaveBeenCalled();
  });
  it("entrega una sola vez incluso con dos solicitudes concurrentes", async () => {
    const results = await Promise.allSettled([handleSupportTicket(input()), handleSupportTicket(input())]);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    expect(mocks.sendText).toHaveBeenCalledTimes(1);
    expect(mocks.sendText).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "cv_test", organizationId: "org_test", expectedWhatsappWebAccountId: "wa_origin" }));
    await expect(handleSupportTicket(input())).resolves.toMatchObject({ status: "sent", messageId: "msg_test" });
    expect(mocks.sendText).toHaveBeenCalledTimes(1);
  });
  it("rechaza otro chat y otra suscripción para el mismo ticket", async () => {
    await handleSupportTicket({ ...input(), action: "register" });
    await expect(handleSupportTicket({ ...input(), conversationId: "cv_other" })).rejects.toMatchObject({ code: "ticket_conflict" });
    await expect(handleSupportTicket({ ...input(), ticket: { ...input().ticket, subscriptionId: 99 } })).rejects.toMatchObject({ code: "ticket_conflict" });
    expect(mocks.sendText).not.toHaveBeenCalled();
  });
  it("un fallo ambiguo nunca habilita el reenvío", async () => {
    mocks.sendText.mockRejectedValueOnce(new Error("transport timeout"));
    await expect(handleSupportTicket(input())).rejects.toMatchObject({ code: "delivery_uncertain" });
    expect(stored?.status).toBe("needs_review");
    await expect(handleSupportTicket(input())).rejects.toMatchObject({ code: "delivery_uncertain" });
    expect(mocks.sendText).toHaveBeenCalledTimes(1);
  });
  it("permite reintentar solo la entrega si falló antes del transporte", async () => {
    mocks.sendText.mockRejectedValueOnce(new SendError("not_connected", "No conectado"));
    await expect(handleSupportTicket(input())).rejects.toMatchObject({ code: "delivery_failed" });
    expect(stored?.status).toBe("failed");
    await expect(handleSupportTicket(input())).resolves.toMatchObject({ status: "sent" });
  });
  it("rechaza pendientes, reparaciones y cambios de reemplazo ya entregado", async () => {
    await expect(handleSupportTicket({ ...input(), ticket: { ...input().ticket, status: "open" } })).rejects.toMatchObject({ code: "not_replaced" });
    await expect(handleSupportTicket({ ...input(), ticket: { ...input().ticket, resolutionType: "repaired" } })).rejects.toMatchObject({ code: "not_replaced" });
    expect(mocks.sendText).not.toHaveBeenCalled();
    await handleSupportTicket(input());
    await expect(handleSupportTicket({ ...input(), ticket: { ...input().ticket, newAccountId: 99 } })).rejects.toMatchObject({ code: "replacement_changed" });
    expect(mocks.sendText).toHaveBeenCalledTimes(1);
  });
  it("no envía si el chat no existe o no es individual", async () => {
    chatExists = false;
    await expect(handleSupportTicket(input())).rejects.toMatchObject({ code: "not_found" });
    expect(mocks.sendText).not.toHaveBeenCalled();
  });
});
