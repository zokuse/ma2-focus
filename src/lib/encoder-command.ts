/**
 * Format a relative grandMA2 attribute command.
 * CRITICAL: grandMA2 requires a whitespace after `+` or `-` (`At + 2.5` / `At - 2.5`)
 * so negative deltas subtract from the fixture's current value instead of jumping
 * to an absolute negative number (or clamping to 0).
 */
export function formatMa2RelativeAttributeCommand(
  attrName: string,
  deltaUnits: number,
): string | null {
  const rounded = Math.round(deltaUnits * 100) / 100;
  if (Math.abs(rounded) < 0.01) return null;
  const absFormatted = Math.abs(rounded)
    .toFixed(2)
    .replace(/\.?0+$/, "");
  const sign = rounded > 0 ? "+" : "-";
  return `Attribute "${attrName}" At ${sign} ${absFormatted}`;
}

export function clampEncoderValue(
  attrName: string,
  value: number,
  minOverride?: number,
  maxOverride?: number,
): number {
  const lower = attrName.toLowerCase();
  const isPan = lower.includes("pan");
  const isTilt = lower.includes("tilt");
  const minVal =
    typeof minOverride === "number" && Number.isFinite(minOverride)
      ? minOverride
      : isPan
        ? -270
        : isTilt
          ? -135
          : 0;
  const maxVal =
    typeof maxOverride === "number" && Number.isFinite(maxOverride)
      ? maxOverride
      : isPan
        ? 270
        : isTilt
          ? 135
          : 100;
  return Math.max(minVal, Math.min(maxVal, value));
}

/**
 * Format encoder wheel readout as a plain 1-decimal number (no °, %, or Δ):
 * - Regular attributes: clamped 0.0..100.0 (e.g. "1.0", "87.5", "100.0")
 * - Pan / Tilt: signed, can exceed 100.0 (e.g. "-45.5", "0.0", "142.3")
 */
export function formatEncoderValue(
  attrName: string,
  value: number | undefined,
  minOverride?: number,
  maxOverride?: number,
): string {
  if (value === undefined || !Number.isFinite(value)) return "0.0";
  const clamped = clampEncoderValue(attrName, value, minOverride, maxOverride);
  const rounded = Math.round(clamped * 10) / 10;
  const normalized = Math.abs(rounded) < 0.05 ? 0 : rounded;
  return normalized.toFixed(1);
}

/**
 * Increment per single grandMA2 encoder click (24 clicks/revolution):
 * - Normal: 0.5% of natural range (Pan 540° -> 2.7°, Tilt 270° -> 1.35°, other -> 0.5%)
 * - Fine:   0.05% (10x finer than Normal: Pan 0.27°, Tilt 0.14°, other 0.05%)
 * - Ultra:  0.01 micro-step (matches 16-bit Pan/Tilt ~1 raw DMX step on a 540° beam)
 */
export function getMa2EncoderClickUnits(
  attrName: string,
  precision: "normal" | "fine" | "ultra",
): number {
  const lower = attrName.toLowerCase();
  const isPan = lower.includes("pan");
  const isTilt = lower.includes("tilt");
  const naturalRange = isPan ? 540 : isTilt ? 270 : 100;

  if (precision === "normal") {
    return Math.round(naturalRange * 0.005 * 100) / 100;
  }
  if (precision === "fine") {
    return Math.round(naturalRange * 0.0005 * 100) / 100;
  }
  return 0.01;
}

/**
 * Accumulates rapid encoder / XY trackpad deltas per channel over `intervalMs`
 * so no intermediate pointer movement is ever lost while throttling Telnet writes.
 */
export class DeltaAccumulator<TMeta> {
  private readonly intervalMs: number;
  private readonly pending = new Map<
    string,
    { delta: number; meta: TMeta }
  >();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly lastSentAt = new Map<string, number>();

  constructor(intervalMs = 60) {
    this.intervalMs = intervalMs;
  }

  push(
    key: string,
    delta: number,
    meta: TMeta,
    emit: (summedDelta: number, meta: TMeta) => void,
    now = performance.now(),
  ): void {
    const existing = this.pending.get(key);
    const totalDelta = (existing?.delta ?? 0) + delta;

    const last = this.lastSentAt.get(key) ?? 0;
    const elapsed = now - last;

    if (elapsed >= this.intervalMs && !this.timers.has(key)) {
      this.pending.delete(key);
      this.lastSentAt.set(key, now);
      emit(totalDelta, meta);
      return;
    }

    this.pending.set(key, { delta: totalDelta, meta });
    if (!this.timers.has(key)) {
      const wait = Math.max(5, this.intervalMs - elapsed);
      const timer = setTimeout(() => {
        this.timers.delete(key);
        const item = this.pending.get(key);
        if (item !== undefined) {
          this.pending.delete(key);
          this.lastSentAt.set(key, performance.now());
          emit(item.delta, item.meta);
        }
      }, wait);
      this.timers.set(key, timer);
    }
  }

  clearKey(key: string): void {
    const timer = this.timers.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(key);
    }
    this.pending.delete(key);
  }

  clearAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pending.clear();
  }
}
