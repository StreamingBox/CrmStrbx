import { describe, expect, it } from "vitest";
import { imageFileFromClipboard } from "@/lib/clipboard-image";

function clipboard(items: DataTransferItem[], files: File[] = []): DataTransfer {
  return { items, files } as unknown as DataTransfer;
}

function item(kind: string, type: string, file: File | null): DataTransferItem {
  return { kind, type, getAsFile: () => file } as unknown as DataTransferItem;
}

describe("imageFileFromClipboard", () => {
  it("reusa la imagen del portapapeles", () => {
    const image = new File(["png"], "recorte.png", { type: "image/png" });
    const result = imageFileFromClipboard(
      clipboard([item("file", "image/png", image)])
    );

    expect(result).toBe(image);
  });

  it("no intercepta un pegado de texto", () => {
    const result = imageFileFromClipboard(
      clipboard([item("string", "text/plain", null)])
    );

    expect(result).toBeNull();
  });

  it("asigna nombre y MIME a recortes sin nombre", () => {
    const unnamed = new File(["jpeg"], "", { type: "" });
    const result = imageFileFromClipboard(
      clipboard([item("file", "image/jpeg", unnamed)]),
      123
    );

    expect(result?.name).toBe("captura-123.jpg");
    expect(result?.type).toBe("image/jpeg");
  });
});
