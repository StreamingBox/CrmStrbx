const memoryKeys = new Map<string, { key: string; completedAt: number | null }>();

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (!value || typeof value !== "object") return JSON.stringify(value);
  return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
}

function storageKey(scope: string, request: unknown): string {
  return `strbx-sales-operation:${scope}:${encodeURIComponent(stable(request))}`;
}

export function getStreamingBoxIdempotencyKey(
  scope: string,
  request: unknown,
): string {
  const id = storageKey(scope, request);
  let stored: { key: string; completedAt: number | null } | null = null;
  try {
    const raw = sessionStorage.getItem(id);
    stored = raw ? JSON.parse(raw) as typeof stored : memoryKeys.get(id) ?? null;
  } catch {
    stored = memoryKeys.get(id) ?? null;
  }
  if (stored && stored.completedAt === null) {
    return stored.key;
  }
  const key = crypto.randomUUID();
  const next = { key, completedAt: null };
  memoryKeys.set(id, next);
  try { sessionStorage.setItem(id, JSON.stringify(next)); } catch { /* Usa el respaldo en memoria. */ }
  return key;
}

export function markStreamingBoxOperationComplete(
  scope: string,
  request: unknown,
  key: string,
  now = Date.now()
): void {
  const id = storageKey(scope, request);
  const completed = { key, completedAt: now };
  memoryKeys.set(id, completed);
  try { sessionStorage.setItem(id, JSON.stringify(completed)); } catch { /* El servidor conserva la clave. */ }
}

/** Libera la clave solo tras una respuesta terminal que confirma que no hubo cobro. */
export function markStreamingBoxOperationFailed(
  scope: string,
  request: unknown,
  key: string,
  now = Date.now()
): void {
  const id = storageKey(scope, request);
  let stored: { key: string; completedAt: number | null } | null = null;
  try {
    const raw = sessionStorage.getItem(id);
    stored = raw ? JSON.parse(raw) as typeof stored : memoryKeys.get(id) ?? null;
  } catch {
    stored = memoryKeys.get(id) ?? null;
  }
  if (!stored || stored.key !== key) return;
  const failed = { key, completedAt: now };
  memoryKeys.set(id, failed);
  try { sessionStorage.setItem(id, JSON.stringify(failed)); } catch { /* El servidor conserva la decisión terminal. */ }
}
