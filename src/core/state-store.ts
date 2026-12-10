export interface PersistedViewportState {
  zoom: number;
  panX: number;
  panY: number;
  userAdjusted: boolean;
  wheelZoomActive: boolean;
}

export interface PersistedDiagramState {
  presetOverrideId?: string | null;
  motionOverride?: boolean | null;
  motionModeOverride?: "off" | "focus" | "all" | null;
  viewport?: PersistedViewportState;
}

export function hashSource(source: string): string {
  const normalized = source.replace(/\r\n/g, "\n").trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildDiagramPersistenceKey(
  scope: string,
  source: string,
  fallbackIndex?: number
): string {
  const cleanScope = scope.trim() || "default";
  const normalized = source.replace(/\r\n/g, "\n").trim();
  if (normalized.length > 0) {
    return `${cleanScope}::${hashSource(normalized)}`;
  }
  return `${cleanScope}::idx-${fallbackIndex ?? 0}`;
}

export class DiagramStateStore {
  private readonly maxEntries: number;
  private readonly entries = new Map<string, PersistedDiagramState>();

  constructor(maxEntries = 300) {
    this.maxEntries = Math.max(10, maxEntries);
  }

  get(key: string): PersistedDiagramState | undefined {
    const existing = this.entries.get(key);
    if (!existing) return undefined;
    // Refresh LRU order
    this.entries.delete(key);
    this.entries.set(key, existing);
    return existing;
  }

  patch(key: string, partial: Partial<PersistedDiagramState>): PersistedDiagramState {
    const prev = this.entries.get(key) ?? {};
    const next: PersistedDiagramState = {
      ...prev,
      ...partial,
      viewport: partial.viewport
        ? { ...partial.viewport }
        : prev.viewport
          ? { ...prev.viewport }
          : undefined
    };

    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, next);

    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }

    return next;
  }

  migrate(oldKey: string, newKey: string): PersistedDiagramState | undefined {
    if (oldKey === newKey) return this.get(newKey);
    const existing = this.entries.get(oldKey);
    if (!existing) return this.get(newKey);
    const cloned: PersistedDiagramState = {
      ...existing,
      viewport: existing.viewport ? { ...existing.viewport } : undefined
    };
    this.entries.delete(oldKey);
    if (this.entries.has(newKey)) {
      this.entries.delete(newKey);
    }
    this.entries.set(newKey, cloned);
    return cloned;
  }

  clear(): void {
    this.entries.clear();
  }

  size(): number {
    return this.entries.size;
  }
}
