import { describe, expect, it, vi } from "vitest";
import { reconcileWhatsappEcho } from "@/server/whatsapp-web/echo";
describe("eco del celular sin retraso artificial ni duplicados CRM", () => {
  it("importa un mensaje del teléfono sin esperar 2,5 segundos", async () => {
    vi.useFakeTimers();
    try {
      const ingest = vi.fn().mockResolvedValue(undefined);
      await reconcileWhatsappEcho([], () => true, ingest);
      expect(ingest).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it("espera la confirmación del envío CRM y suprime su eco incluso si el evento llegó antes", async () => {
    let resolve!: () => void;
    let confirmed = false;
    const send = new Promise<void>((yes) => { resolve = () => { confirmed = true; yes(); }; });
    const ingest = vi.fn();
    const work = reconcileWhatsappEcho([send], () => !confirmed, ingest);
    expect(ingest).not.toHaveBeenCalled();
    resolve(); await work;
    expect(ingest).not.toHaveBeenCalled();
  });
});
