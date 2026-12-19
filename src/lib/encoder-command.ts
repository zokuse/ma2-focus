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
  const rounded = Math.round(deltaUnits * 10) / 10;
  if (Math.abs(rounded) < 0.1) return null;
  const absFormatted = Math.abs(rounded).toFixed(1).replace(/\.0$/, "");
  const sign = rounded > 0 ? "+" : "-";
  return `Attribute "${attrName}" At ${sign} ${absFormatted}`;
}

export function formatPanTiltRelativeCommand(
  deltaPanDeg: number,
  deltaTiltDeg: number,
): string | null {
  const parts: string[] = [];
  const panCmd = formatMa2RelativeAttributeCommand("Pan", deltaPanDeg);
  const tiltCmd = formatMa2RelativeAttributeCommand("Tilt", deltaTiltDeg);
  if (panCmd) parts.push(panCmd);
  if (tiltCmd) parts.push(tiltCmd);
  return parts.length > 0 ? parts.join("; ") : null;
}

export function formatMa2EncoderResolutionCommand(
  precision: "normal" | "fine" | "ultra",
): string {
  return `Assign Attribute * /encoderresolution=${precision}`;
}

export function getAttributeFullTurnUnits(attrName: string): number {
  const lower = attrName.toLowerCase();
  if (lower.includes("pan")) return 180;
  if (lower.includes("tilt")) return 120;
  return 100;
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

  clearAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pending.clear();
  }
}
