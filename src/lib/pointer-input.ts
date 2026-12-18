export function shouldAcceptPointerDown(
  pointerType: string,
  button: number,
  locked: boolean,
): boolean {
  if (locked) return false;
  // For mouse input, accept only primary (left) button so right-click context
  // or middle-click scroll doesn't trigger live lighting cues.
  if (pointerType === "mouse" && button !== 0) return false;
  return true;
}

export function isMatchingPointer(
  activePointerId: number | null,
  eventPointerId: number,
): boolean {
  return activePointerId !== null && activePointerId === eventPointerId;
}

export class MultiNodeCoalescer<T> {
  private readonly intervalMs: number;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly pending = new Map<string, T>();
  private readonly lastSentAt = new Map<string, number>();

  constructor(intervalMs = 35) {
    this.intervalMs = intervalMs;
  }

  dispatch(
    key: string,
    payload: T,
    emit: (item: T) => void,
    flush = false,
    now = performance.now(),
  ): void {
    if (flush) {
      const t = this.timers.get(key);
      if (t) {
        clearTimeout(t);
        this.timers.delete(key);
      }
      this.pending.delete(key);
      this.lastSentAt.set(key, now);
      emit(payload);
      return;
    }

    const last = this.lastSentAt.get(key) ?? 0;
    const elapsed = now - last;
    if (elapsed >= this.intervalMs) {
      this.lastSentAt.set(key, now);
      this.pending.delete(key);
      emit(payload);
      return;
    }

    this.pending.set(key, payload);
    if (!this.timers.has(key)) {
      const timer = setTimeout(() => {
        this.timers.delete(key);
        const latest = this.pending.get(key);
        if (latest !== undefined) {
          this.pending.delete(key);
          this.lastSentAt.set(key, performance.now());
          emit(latest);
        }
      }, this.intervalMs - elapsed);
      this.timers.set(key, timer);
    }
  }

  clearAll(): void {
    for (const t of this.timers.values()) {
      clearTimeout(t);
    }
    this.timers.clear();
    this.pending.clear();
  }
}
