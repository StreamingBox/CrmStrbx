/** La bandera de animación vive en VP8X; no se transforma ni pierde el WebP. */
export function isAnimatedWebp(data: Uint8Array): boolean {
  const tag = (offset: number) => String.fromCharCode(...data.subarray(offset, offset + 4));
  if (data.length < 21 || tag(0) !== "RIFF" || tag(8) !== "WEBP") return false;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let offset = 12; offset + 8 <= data.length;) {
    const name = tag(offset);
    const length = view.getUint32(offset + 4, true);
    if (name === "ANIM" || name === "ANMF") return true;
    if (name === "VP8X" && length >= 1 && offset + 8 < data.length && (data[offset + 8]! & 2) !== 0) return true;
    offset += 8 + length + (length % 2);
  }
  return false;
}

export type ImportedSticker = { assetId: string; url: string; animated: boolean };
