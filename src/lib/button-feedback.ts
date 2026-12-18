import type { ToscColor } from "@/types/virtual-console";

export function toRgbaCss(c: ToscColor, alphaMultiplier = 1): string {
  const r = Math.round(Math.max(0, Math.min(1, c.r)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, c.g)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, c.b)) * 255);
  const a = Math.max(0, Math.min(1, c.a * alphaMultiplier));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export type ButtonMode = 0 | 1 | 2;

export interface ButtonPressTransition {
  accepted: boolean;
  nextValue: number;
  action: "press" | "toggle-on" | "toggle-off";
  isMomentary: boolean;
}

export interface ButtonReleaseTransition {
  accepted: boolean;
  nextValue: number;
  action: "release";
}

export function isToggleButton(buttonType?: ButtonMode): boolean {
  return buttonType === 1 || buttonType === 2;
}

export function resolveButtonPress(
  buttonType: ButtonMode | undefined,
  currentValue: number,
  locked: boolean,
): ButtonPressTransition | null {
  if (locked) return null;
  if (isToggleButton(buttonType)) {
    const nextValue = currentValue > 0.5 ? 0 : 1;
    return {
      accepted: true,
      nextValue,
      action: nextValue > 0.5 ? "toggle-on" : "toggle-off",
      isMomentary: false,
    };
  }
  return {
    accepted: true,
    nextValue: 1,
    action: "press",
    isMomentary: true,
  };
}

export function resolveButtonRelease(
  buttonType: ButtonMode | undefined,
  isPressed: boolean,
): ButtonReleaseTransition | null {
  if (isToggleButton(buttonType) || !isPressed) return null;
  return {
    accepted: true,
    nextValue: 0,
    action: "release",
  };
}

export function computeButtonFeedbackStyles(
  color: ToscColor,
  opts: {
    hasBackground: boolean;
    hasOutline: boolean;
    outlineStyle: 0 | 1;
    isActive: boolean;
    isFlashing: boolean;
  },
) {
  const lit = opts.isActive || opts.isFlashing;
  const bgAlpha = opts.isActive
    ? 0.92
    : opts.isFlashing
      ? 0.58
      : opts.hasBackground
        ? 0.28
        : 0;
  const borderStyle = opts.outlineStyle === 1 ? "dashed" : "solid";

  return {
    backgroundColor: toRgbaCss(color, bgAlpha),
    border: opts.hasOutline
      ? `3px ${borderStyle} ${toRgbaCss(color, lit ? 1 : 0.78)}`
      : "none",
    boxShadow: opts.isActive
      ? `0 0 26px ${toRgbaCss(color, 0.65)}, inset 0 0 18px ${toRgbaCss(color, 0.48)}`
      : opts.isFlashing
        ? `0 0 16px ${toRgbaCss(color, 0.42)}`
        : "inset 0 1px 0 rgba(255,255,255,0.06)",
    transform: opts.isActive ? "scale(0.97)" : "scale(1)",
  };
}
