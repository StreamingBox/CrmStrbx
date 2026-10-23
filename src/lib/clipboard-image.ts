/** Convierte la imagen pegada en un archivo que acepta el envío de adjuntos. */
export function imageFileFromClipboard(
  clipboardData: Pick<DataTransfer, "items" | "files">,
  now = Date.now()
): File | null {
  const imageItem = Array.from(clipboardData.items).find(
    (item) => item.kind === "file" && item.type.toLowerCase().startsWith("image/")
  );
  const file =
    imageItem?.getAsFile() ??
    Array.from(clipboardData.files).find((item) =>
      item.type.toLowerCase().startsWith("image/")
    ) ??
    null;
  if (!file) return null;

  const mimeType = file.type || imageItem?.type;
  if (!mimeType?.toLowerCase().startsWith("image/")) return null;
  const extension = mimeType.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "png";
  const normalizedExtension = extension.toLowerCase() === "jpeg" ? "jpg" : extension;
  const name = file.name || `captura-${now}.${normalizedExtension}`;

  if (file.name && file.type === mimeType) return file;
  return new File([file], name, { type: mimeType });
}
