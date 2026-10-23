export type WhatsAppTextPart =
  | { type: "text"; text: string }
  | { type: "link"; text: string; href: string }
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

type ParsedLink = { text: string; href: string; trailing: string } | { text: string };

function linkAt(value: string, cursor: number): ParsedLink | null {
  const match = /^https?:\/\/[^\s<>"']+/iu.exec(value.slice(cursor));
  if (!match) return null;

  const raw = match[0];
  let linkText = raw;
  while (/[.,!?;:]$/u.test(linkText)) linkText = linkText.slice(0, -1);
  for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]] as const) {
    while (linkText.endsWith(close)) {
      const opens = [...linkText].filter((char) => char === open).length;
      const closes = [...linkText].filter((char) => char === close).length;
      if (closes <= opens) break;
      linkText = linkText.slice(0, -1);
    }
  }

  try {
    const url = new URL(linkText);
    if (!url.hostname || url.username || url.password || !["http:", "https:"].includes(url.protocol)) {
      return { text: raw };
    }
    return { text: linkText, href: url.href, trailing: raw.slice(linkText.length) };
  } catch {
    return { text: raw };
  }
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
    if (value.startsWith("http://", cursor) || value.startsWith("https://", cursor)) {
      const link = linkAt(value, cursor);
      if (link && "href" in link) {
        parts.push({ type: "link", text: link.text, href: link.href });
        appendText(parts, link.trailing);
        cursor += link.text.length + link.trailing.length;
        continue;
      }
      if (link) {
        appendText(parts, link.text);
        cursor += link.text.length;
        continue;
      }
    }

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
