export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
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

/** Real grandMA2 physical encoders have 24 discrete detents (clicks) per revolution (15 deg/click). */
export const MA2_ENCODER_CLICKS_PER_REV = 24;
export const MA2_ENCODER_CLICK_NORM = 1 / MA2_ENCODER_CLICKS_PER_REV;

/**
 * Consumes discrete mechanical clicks (detents) from accumulated normalized
 * wheel rotation so slow drags never lose angle and every step feels clicky.
 */
export function consumeEncoderDetents(opts: {
  pendingNorm: number;
  baseDeltaNorm: number;
  clicksPerRev?: number;
}): { clicks: number; remainingNorm: number } {
  const clicksPerRev = opts.clicksPerRev ?? MA2_ENCODER_CLICKS_PER_REV;
  const totalClicks = (opts.pendingNorm + opts.baseDeltaNorm) * clicksPerRev;
  const clicks = Math.trunc(totalClicks);
  const remainingNorm = (totalClicks - clicks) / clicksPerRev;
  return { clicks, remainingNorm };
}
