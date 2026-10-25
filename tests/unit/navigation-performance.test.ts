import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeLiveEvents, type EventHandlers } from "@/lib/live-events";
import { NavigationSnapshots } from "@/lib/navigation-snapshots";
import { resumeWhatsappForNavigation } from "@/server/whatsapp-web/auto-resume";

const resume = vi.hoisted(() => vi.fn());
vi.mock("@/server/whatsapp-web/client", () => ({ resumeConfiguredWhatsappWebAccounts: resume }));

class FakeEventSource extends EventTarget {
  static instances: FakeEventSource[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(readonly url: string) { super(); FakeEventSource.instances.push(this); }
  emit(event: string, data: unknown) {
    this.dispatchEvent(new MessageEvent(event, { data: JSON.stringify(data) }));
  }
}
const stops: (() => void)[] = [];
function subscribe(get: () => EventHandlers) {
  const stop = subscribeLiveEvents(get);
  stops.push(stop);
  return stop;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
  FakeEventSource.instances = [];
  resume.mockReset().mockResolvedValue(undefined);
  delete (globalThis as typeof globalThis & { __strbxWhatsappResumeChecks?: unknown }).__strbxWhatsappResumeChecks;
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("eventos compartidos al navegar", () => {
  it("menú e inbox usan una conexión, callbacks actuales y cierre al salir del último", () => {
    let handler = vi.fn();
    const second = vi.fn();
    const stopFirst = subscribe(() => ({ onMessageNew: handler }));
    subscribe(() => ({ onMessageNew: second }));
    expect(FakeEventSource.instances).toHaveLength(1);
    const source = FakeEventSource.instances[0]!;
    source.emit("message.new", { conversationId: "cv_1" });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    handler = vi.fn();
    source.emit("message.new", { conversationId: "cv_2" });
    expect(handler).toHaveBeenCalledTimes(1);
    stopFirst();
    expect(source.close).not.toHaveBeenCalled();
    source.emit("message.new", { conversationId: "cv_3" });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(3);
  });

  it("reconcilia una vez al reconectar y aísla JSON inválido y fallos de consumidores", () => {
    const catchUp = vi.fn();
    const event = vi.fn();
    subscribe(() => ({ onMessageNew() { throw new Error("consumidor"); }, onReconnect: catchUp }));
    subscribe(() => ({ onMessageNew: event, onReconnect: catchUp }));
    const source = FakeEventSource.instances[0]!;
    source.onopen?.();
    expect(catchUp).not.toHaveBeenCalled();
    source.dispatchEvent(new MessageEvent("message.new", { data: "{" }));
    expect(event).not.toHaveBeenCalled();
    source.emit("message.new", {});
    expect(event).toHaveBeenCalledTimes(1);
    source.onerror?.();
    source.onopen?.();
    source.onopen?.();
    expect(catchUp).toHaveBeenCalledTimes(2);
  });

  it("una conexión de una sesión cerrada no entrega eventos a la nueva", () => {
    const stop = subscribe(() => ({}));
    const old = FakeEventSource.instances[0]!;
    stop();
    expect(old.close).toHaveBeenCalledOnce();
    const next = vi.fn();
    subscribe(() => ({ onMessageNew: next }));
    old.emit("message.new", {});
    expect(next).not.toHaveBeenCalled();
    FakeEventSource.instances[1]!.emit("message.new", {});
    expect(next).toHaveBeenCalledOnce();
  });
});

describe("copias breves de listas", () => {
  it("caducan, tienen límite y no se comparten entre sesiones", () => {
    const first = new NavigationSnapshots(1000, 2);
    const second = new NavigationSnapshots(1000, 2);
    first.set("inbox", ["cliente"]);
    expect(second.get("inbox")).toBeUndefined();
    expect(first.get("inbox")).toEqual(["cliente"]);
    first.set("contacts", []);
    first.set("pipeline", []);
    expect(first.get("inbox")).toBeUndefined();
    vi.advanceTimersByTime(1001);
    expect(first.get("contacts")).toBeUndefined();
  });
});

describe("reanudación de WhatsApp fuera de la navegación", () => {
  it("comparte consultas en vuelo, limita revisiones y conserva el ámbito de organización", async () => {
    const a = resumeWhatsappForNavigation("org_a");
    expect(resumeWhatsappForNavigation("org_a")).toBe(a);
    await Promise.all([a, resumeWhatsappForNavigation("org_b")]);
    expect(resume.mock.calls).toEqual([["org_a"], ["org_b"]]);
    await resumeWhatsappForNavigation("org_a");
    expect(resume).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(30_001);
    await resumeWhatsappForNavigation("org_a");
    expect(resume).toHaveBeenCalledTimes(3);
  });

  it("un fallo puede reintentarse en la siguiente revisión", async () => {
    resume.mockRejectedValueOnce(new Error("database"));
    await expect(resumeWhatsappForNavigation("org_a")).rejects.toThrow("database");
    await resumeWhatsappForNavigation("org_a");
    expect(resume).toHaveBeenCalledTimes(2);
  });
});
