export interface TapCallbacks {
  onImmediateAck?: () => void;
  onSingleCommit: () => void;
  onDoubleDetected?: () => void;
}

interface PendingTap {
  targetKey: string;
  timerId: ReturnType<typeof setTimeout>;
  callbacks: TapCallbacks;
}

/**
 * Disambiguates single taps from fast double taps on named diagram targets
 * without relying on `PointerEvent.detail` (which can be 0 in Electron/Chromium).
 */
export class ClickDisambiguator {
  private readonly delayMs: number;
  private pending: PendingTap | null = null;

  constructor(delayMs = 190) {
    this.delayMs = delayMs;
  }

  /**
   * Registers a completed tap on `targetKey`.
   * - If a pending tap exists for the same key, cancels it and triggers `onDoubleDetected`.
   * - If a pending tap exists for a different key, cancels the previous pending tap first.
   * - Otherwise fires `onImmediateAck` synchronously and schedules `onSingleCommit` after `delayMs`.
   */
  registerTap(targetKey: string, callbacks: TapCallbacks): "pending" | "double" {
    if (this.pending && this.pending.targetKey === targetKey) {
      const prev = this.pending;
      clearTimeout(prev.timerId);
      this.pending = null;
      callbacks.onDoubleDetected?.();
      return "double";
    }

    if (this.pending) {
      this.cancel();
    }

    callbacks.onImmediateAck?.();

    const timerId = setTimeout(() => {
      if (!this.pending || this.pending.targetKey !== targetKey || this.pending.timerId !== timerId) {
        return;
      }
      const active = this.pending;
      this.pending = null;
      active.callbacks.onSingleCommit();
    }, this.delayMs);

    this.pending = {
      targetKey,
      timerId,
      callbacks
    };

    return "pending";
  }

  /**
   * Cancels any active pending tap timer without committing it.
   */
  cancel(): void {
    if (!this.pending) return;
    clearTimeout(this.pending.timerId);
    this.pending = null;
  }

  /**
   * Resets internal state cleanly (alias of `cancel`).
   */
  reset(): void {
    this.cancel();
  }

  /**
   * Returns whether a single tap is currently awaiting disambiguation (optionally for `targetKey`).
   */
  isPending(targetKey?: string): boolean {
    if (!this.pending) return false;
    return targetKey === undefined || this.pending.targetKey === targetKey;
  }
}
