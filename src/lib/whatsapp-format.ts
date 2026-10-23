export type WhatsAppTextPart =
  | { type: "text"; text: string }
  | {
      type: "bold" | "italic" | "strike" | "monospace";
      children: WhatsAppTextPart[];
    };

const MARKERS = ["```", "**", "*", "_", "~"] as const;
const MAX_NESTING = 8;

function isWordCharacter(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}]/u.test(char);
}

function appendText(parts: WhatsAppTextPart[], text: string): void {
  if (!text) return;
  const previous = parts.at(-1);
  if (previous?.type === "text") previous.text += text;
  else parts.push({ type: "text", text });
}

/** Convierte el formato de WhatsApp a partes seguras para renderizar en React. */
export function parseWhatsAppText(
  value: string,
  depth = 0
): WhatsAppTextPart[] {
  if (depth >= MAX_NESTING) return [{ type: "text", text: value }];

  const parts: WhatsAppTextPart[] = [];
  let cursor = 0;

  while (cursor < value.length) {
    const marker = MARKERS.find((candidate) => value.startsWith(candidate, cursor));
    if (!marker) {
      appendText(parts, value[cursor] ?? "");
      cursor += 1;
      continue;
    }

    // No interpretes la mitad de un delimitador doble si quedó sin pareja.
    if (
      (marker === "*" && (value[cursor - 1] === "*" || value[cursor + 1] === "*")) ||
      (marker === "_" && isWordCharacter(value[cursor - 1]))
    ) {
      appendText(parts, marker);
      cursor += marker.length;
      continue;
    }

    const contentStart = cursor + marker.length;
    let closing = value.indexOf(marker, contentStart);
    while (closing >= 0) {
      const content = value.slice(contentStart, closing);
      const afterClosing = value[closing + marker.length];
      const validContent =
        content.length > 0 &&
        (marker === "```" ||
          (!/^\s/u.test(content) && !/\s$/u.test(content)));
      const validUnderscoreBoundary =
        marker !== "_" || !isWordCharacter(afterClosing);

      if (validContent && validUnderscoreBoundary) break;
      closing = value.indexOf(marker, closing + marker.length);
    }

    if (closing < 0) {
      appendText(parts, marker);
      cursor += marker.length;
      continue;
    }

    const content = value.slice(contentStart, closing);
    const type =
      marker === "```"
        ? "monospace"
        : marker === "**" || marker === "*"
          ? "bold"
          : marker === "_"
            ? "italic"
            : "strike";
    parts.push({
      type,
      children:
        type === "monospace"
          ? [{ type: "text", text: content }]
          : parseWhatsAppText(content, depth + 1),
    });
    cursor = closing + marker.length;
  }

  return parts;
}
