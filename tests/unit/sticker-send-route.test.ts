import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/conversations/[id]/messages/media/route";
import { importedStickerFile } from "@/server/whatsapp/stickers";
import { sendMediaMessage } from "@/server/inbox/send";

vi.mock("@/lib/api", async (original) => ({
  ...await original<typeof import("@/lib/api")>(),
  withAuth: (handler: (...args: unknown[]) => unknown) => (...args: unknown[]) => handler({ organizationId: "org_fixture" }, ...args),
}));
vi.mock("@/server/inbox/queries", () => ({ getConversation: vi.fn().mockResolvedValue({}) }));
vi.mock("@/server/whatsapp/stickers", () => ({ importedStickerFile: vi.fn() }));
vi.mock("@/server/inbox/send", () => ({ sendMediaMessage: vi.fn(), SendError: class extends Error {} }));
beforeEach(() => vi.clearAllMocks());

function request(assetId: string) {
  return new Request("http://localhost/api/conversations/cv_fixture/messages/media", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stickerAssetId: assetId }),
  });
}
describe("reutilizar stickers de forma autenticada", () => {
  it("un sticker ausente o de otra organización no llega al transporte", async () => {
    vi.mocked(importedStickerFile).mockResolvedValue(null);
    const response = await POST(request("asset_other"), { params: Promise.resolve({ id: "cv_fixture" }) });
    expect(response.status).toBe(404);
    expect(importedStickerFile).toHaveBeenCalledWith("org_fixture", "asset_other");
    expect(sendMediaMessage).not.toHaveBeenCalled();
  });
  it("envía el sticker guardado una vez con su opción nativa y sin convertirlo en documento", async () => {
    vi.mocked(importedStickerFile).mockResolvedValue({ data: Buffer.from("webp_fixture"), mimeType: "image/webp", fileName: "sticker.webp" });
    vi.mocked(sendMediaMessage).mockResolvedValue({ messageId: "msg_fixture" });
    const response = await POST(request("asset_fixture"), { params: Promise.resolve({ id: "cv_fixture" }) });
    expect(response.status).toBe(201);
    expect(sendMediaMessage).toHaveBeenCalledOnce();
    expect(sendMediaMessage).toHaveBeenCalledWith(expect.objectContaining({
      organizationId: "org_fixture", conversationId: "cv_fixture", sendAsSticker: true, caption: undefined,
      file: expect.objectContaining({ mimeType: "image/webp" }),
    }));
  });
});
