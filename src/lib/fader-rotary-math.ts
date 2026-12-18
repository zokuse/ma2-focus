export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function computeAbsoluteFaderValue(opts: {
  clientX: number;
  clientY: number;
  rectLeft: number;
  rectTop: number;
  rectWidth: number;
  rectHeight: number;
  isHorizontal: boolean;
}): number {
  if (opts.isHorizontal) {
    const ratio = (opts.clientX - opts.rectLeft) / Math.max(1, opts.rectWidth);
    return clamp01(ratio);
  }
  const ratio = 1 - (opts.clientY - opts.rectTop) / Math.max(1, opts.rectHeight);
  return clamp01(ratio);
}

export function computeRelativeFaderValue(opts: {
  startValue: number;
  deltaX: number;
  deltaY: number;
  trackLength: number;
  isHorizontal: boolean;
  fine?: boolean;
}): number {
  const rawDelta = opts.isHorizontal ? opts.deltaX : -opts.deltaY;
  const scale = opts.fine ? 0.25 : 1;
  const normalizedDelta = (rawDelta / Math.max(1, opts.trackLength)) * scale;
  return clamp01(opts.startValue + normalizedDelta);
}

export function computeCenteredFillBounds(
  value: number,
  isHorizontal: boolean,
): { offsetPct: number; sizePct: number } {
  const pct = clamp01(value) * 100;
  if (pct >= 50) {
    return { offsetPct: 50, sizePct: pct - 50 };
  }
  return {
    offsetPct: isHorizontal ? pct : pct,
    sizePct: 50 - pct,
  };
}

/**
 * Computes normalized delta (-1..+1) from circular pointer movement around the
 * rotary center, handling +/-PI wraparound smoothly.
 */
export function computeEncoderAngleDelta(opts: {
  prevAngleRad: number;
  nextAngleRad: number;
  fine?: boolean;
}): number {
  let diff = opts.nextAngleRad - opts.prevAngleRad;
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  const fullTurnFraction = diff / (Math.PI * 2);
  return fullTurnFraction * (opts.fine ? 0.25 : 1);
}

export function pointerAngleFromCenter(
  clientX: number,
  clientY: number,
  centerX: number,
  centerY: number,
): number {
  return Math.atan2(clientY - centerY, clientX - centerX);
}
