/** Atajo guardado sin la barra inicial, listo para escribir como `/atajo`. */
export function normalizeQuickReplyShortcut(value: string): string {
  return value
    .trim()
    .replace(/^\/+/, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 40);
}

export function isValidQuickReplyShortcut(value: string): boolean {
  return /^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/.test(value);
}

export type SlashCommandMatch = { start: number; query: string } | null;

/** Detecta una barra-comando al final del texto anterior al cursor. */
export function matchQuickReplyCommand(
  text: string,
  cursor: number
): SlashCommandMatch {
  const beforeCursor = text.slice(0, cursor);
  const match = /(?:^|\s)\/([a-zA-Z0-9_-]*)$/.exec(beforeCursor);
  if (!match) return null;
  const query = match[1] ?? "";
  return {
    start: cursor - query.length - 1,
    query: query.toLowerCase(),
  };
}

export function insertQuickReplyText(
  text: string,
  cursor: number,
  start: number,
  body: string
): { text: string; cursor: number } {
  const suffix = text.slice(cursor);
  const needsSpace =
    !body.endsWith(" ") &&
    !body.endsWith("\n") &&
    (suffix.length === 0 || /^[\p{L}\p{N}]/u.test(suffix));
  const inserted = `${body}${needsSpace ? " " : ""}`;
  const nextText = text.slice(0, start) + inserted + text.slice(cursor);
  return { text: nextText, cursor: start + inserted.length };
}
