/** Copias breves en memoria para volver a una sección mientras se revalida. */
export class NavigationSnapshots {
  private entries = new Map<string, { value: unknown; savedAt: number }>();

  constructor(private ttlMs = 60_000, private maxEntries = 8) {}

  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    return entry && Date.now() - entry.savedAt < this.ttlMs
      ? entry.value as T
      : undefined;
  }

  set<T>(key: string, value: T): void {
    if (this.maxEntries <= 0) return;
    this.entries.delete(key);
    this.entries.set(key, { value, savedAt: Date.now() });
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value!);
    }
  }
}
