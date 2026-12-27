"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import {
  MA2_ENCODER_CLICK_NORM,
  clamp01,
  computeEncoderAngleDelta,
  consumeEncoderDetents,
  pointerAngleFromCenter,
} from "@/lib/fader-rotary-math";
import {
  isMatchingPointer,
  shouldAcceptPointerDown,
} from "@/lib/pointer-input";

export type Ma2PageId =
  | "layout-view"
  | "pos-maker"
  | "pos-presets"
  | "encoder";

export type EncoderPrecision = "normal" | "fine" | "ultra";
export type ConsoleStatusTone = "sim" | "connected" | "reconnecting" | "offline";

export type KeyVariant =
  | "dark"
  | "olive"
  | "blue"
  | "red"
  | "clear"
  | "amberActive"
  | "yellowTab";

const KEY_VARIANT_STYLES: Record<KeyVariant, string> = {
  dark: "border-[#9A6414] bg-[#0e0e0e] text-[#f59e0b] hover:bg-[#1a160c]",
  olive: "border-[#6b6314] bg-[#1d1c05] text-[#f59e0b] hover:bg-[#2a2809]",
  blue: "border-[#2563eb] bg-[#0a1c52] text-[#f59e0b] hover:bg-[#10296e]",
  red: "border-[#991b1b] bg-[#3b0707] text-[#fca5a5] hover:bg-[#520a0a]",
  clear:
    "border-neutral-300/75 bg-[#18181b] text-neutral-100 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] hover:bg-[#26262b]",
  amberActive:
    "border-[#f59e0b] bg-[#573806] text-[#fde047] shadow-[0_0_10px_rgba(245,158,11,0.35)]",
  yellowTab:
    "border-[#fde047] bg-[#facc15] text-[#111111] font-semibold shadow-[0_0_12px_rgba(250,204,21,0.45)]",
};

const KEY_ACTIVE_STYLE_OVERRIDES: Partial<Record<KeyVariant, string>> = {
  red: "border-red-400 bg-red-800/90 text-red-50 shadow-[0_0_12px_rgba(239,68,68,0.45)]",
  blue: "border-blue-400 bg-blue-700/90 text-blue-50 shadow-[0_0_12px_rgba(59,130,246,0.45)]",
};

interface Ma2KeyButtonProps {
  label: string;
  subLabel?: string;
  variant?: KeyVariant;
  active?: boolean;
  locked?: boolean;
  className?: string;
  title?: string;
  onPress?: () => void;
  onRelease?: () => void;
  children?: React.ReactNode;
}

export function Ma2KeyButton({
  label,
  subLabel,
  variant = "dark",
  active = false,
  locked = false,
  className = "",
  title,
  onPress,
  onRelease,
  children,
}: Ma2KeyButtonProps) {
  const [pressed, setPressed] = useState(false);
  const pointerIdRef = useRef<number | null>(null);

  const activeStyle = active
    ? (KEY_ACTIVE_STYLE_OVERRIDES[variant] ?? KEY_VARIANT_STYLES.amberActive)
    : KEY_VARIANT_STYLES[variant];

  return (
    <button
      type="button"
      title={title ?? label}
      aria-pressed={active || pressed}
      aria-disabled={locked || undefined}
      onPointerDown={(e) => {
        if (!shouldAcceptPointerDown(e.pointerType, e.button, locked)) return;
        if (pointerIdRef.current !== null) return;
        if (e.pointerType === "mouse") {
          e.preventDefault();
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
        pointerIdRef.current = e.pointerId;
        setPressed(true);
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate(10);
        }
        onPress?.();
      }}
      onPointerUp={(e) => {
        if (!isMatchingPointer(pointerIdRef.current, e.pointerId)) return;
        pointerIdRef.current = null;
        setPressed(false);
        onRelease?.();
      }}
      onPointerCancel={(e) => {
        if (!isMatchingPointer(pointerIdRef.current, e.pointerId)) return;
        pointerIdRef.current = null;
        setPressed(false);
        onRelease?.();
      }}
      onKeyDown={(e) => {
        if (locked || e.repeat) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setPressed(true);
          onPress?.();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          setPressed(false);
          onRelease?.();
        }
      }}
      className={`touch-manipulation select-none min-w-0 overflow-hidden flex flex-col items-center justify-center rounded-[5px] border text-center leading-tight transition-transform duration-75 focus-visible:outline-2 focus-visible:outline-amber-300 ${activeStyle} ${pressed ? "scale-[0.96] brightness-125" : ""} ${
        locked ? "cursor-not-allowed opacity-75" : "cursor-pointer"
      } ${className}`}
    >
      {children ?? (
        <>
          {label ? (
            <span className="max-w-full truncate px-1 text-[clamp(10px,1.02vw,15px)] font-medium tracking-tight">
              {label}
            </span>
          ) : null}
          {subLabel ? (
            <span className="max-w-full truncate px-0.5 text-[clamp(8px,0.78vw,11px)] opacity-85">
              {subLabel}
            </span>
          ) : null}
        </>
      )}
    </button>
  );
}

interface Ma2HapticsBridge {
  tick?: () => void;
  tap?: () => void;
}

let lastHapticTickMs = 0;

function triggerHapticTick() {
  if (typeof window === "undefined") return;
  const now = performance.now();
  // Slightly wider spacing (~55ms) keeps rapid encoder spins crisp instead of buzzy.
  if (now - lastHapticTickMs < 55) return;
  lastHapticTickMs = now;
  const bridge = (window as unknown as { MA2Haptics?: Ma2HapticsBridge }).MA2Haptics;
  if (bridge?.tick) {
    bridge.tick();
    return;
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(14);
  }
}

function triggerHapticTap() {
  if (typeof window === "undefined") return;
  const bridge = (window as unknown as { MA2Haptics?: Ma2HapticsBridge }).MA2Haptics;
  if (bridge?.tap) {
    bridge.tap();
    return;
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(22);
  }
}

interface Ma2RotaryEncoderProps {
  label: string;
  subLabel?: string;
  valueLabel?: string;
  hintLabel?: string;
  onHintPress?: () => void;
  value: number;
  precision?: EncoderPrecision;
  locked?: boolean;
  /** Unassigned / no-fixture wheel: spins freely with muted gray dot, no haptic, no command. */
  empty?: boolean;
  className?: string;
  onStep: (deltaNormalized: number, nextValue: number) => void;
  onReset?: () => void;
}

export function Ma2RotaryEncoder({
  label,
  subLabel,
  valueLabel,
  hintLabel,
  onHintPress,
  value,
  precision = "normal",
  locked = false,
  empty = false,
  className = "",
  onStep,
  onReset,
}: Ma2RotaryEncoderProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const prevAngleRef = useRef<number | null>(null);
  const pendingDeltaRef = useRef(0);
  const downInfoRef = useRef<{ x: number; y: number; moved: boolean } | null>(
    null,
  );
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(
    null,
  );
  const valueRef = useRef(value);
  const [initialDeg] = useState(() => (clamp01(value) - 0.5) * 360);
  const wheelDegRef = useRef(initialDeg);
  const [spinning, setSpinning] = useState(false);
  useEffect(() => {
    valueRef.current = value;
    if (pointerIdRef.current === null) {
      const nextDeg = (clamp01(value) - 0.5) * 360;
      wheelDegRef.current = nextDeg;
      if (ringRef.current) {
        ringRef.current.style.transform = `rotate(${nextDeg}deg)`;
      }
    }
  }, [value]);

  const onStepRef = useRef(onStep);
  const lockedRef = useRef(locked);
  const emptyRef = useRef(empty);
  useEffect(() => {
    onStepRef.current = onStep;
    lockedRef.current = locked;
    emptyRef.current = empty;
  }, [onStep, locked, empty]);

  useEffect(() => {
    pendingDeltaRef.current = 0;
    lastTapRef.current = null;
  }, [precision, locked]);

  const advanceClicksRef = useRef<(clicks: number, haptic?: boolean) => void>(
    () => {},
  );
  useEffect(() => {
    advanceClicksRef.current = (clicks: number, haptic = false) => {
      if (clicks === 0) return;
      const deltaNorm = clicks * MA2_ENCODER_CLICK_NORM;
      const nextVal = (((valueRef.current + deltaNorm) % 1) + 1) % 1;
      valueRef.current = nextVal;
      wheelDegRef.current += clicks * (360 * MA2_ENCODER_CLICK_NORM);
      if (ringRef.current) {
        ringRef.current.style.transform = `rotate(${wheelDegRef.current}deg)`;
      }
      if (haptic && !emptyRef.current && Math.abs(clicks) <= 2) {
        triggerHapticTick();
      }
      if (!emptyRef.current) {
        onStepRef.current(deltaNorm, nextVal);
      }
    };
  });

  useEffect(() => {
    const el = wheelRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (lockedRef.current) return;
      e.preventDefault();
      const clicks = -Math.sign(e.deltaY);
      advanceClicksRef.current(clicks, false);
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  return (
    <div
      ref={wheelRef}
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={empty ? "Encoder kosong" : `Encoder ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamp01(value) * 100)}
      aria-disabled={locked || empty || undefined}
      title={
        empty
          ? "Encoder kosong — tidak ada attribute"
          : onReset && !locked
            ? `${label} — Double-tap untuk reset ke 0`
            : label
      }
      onPointerDown={(e) => {
        if (!shouldAcceptPointerDown(e.pointerType, e.button, locked)) return;
        if (pointerIdRef.current !== null) return;
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const deadzone = Math.max(8, Math.min(rect.width, rect.height) * 0.14);
        const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
        prevAngleRef.current =
          dist < deadzone
            ? null
            : pointerAngleFromCenter(e.clientX, e.clientY, cx, cy);
        downInfoRef.current = { x: e.clientX, y: e.clientY, moved: false };
        pendingDeltaRef.current = 0;
        pointerIdRef.current = e.pointerId;
        setSpinning(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (locked || !isMatchingPointer(pointerIdRef.current, e.pointerId)) {
          return;
        }
        if (
          downInfoRef.current &&
          !downInfoRef.current.moved &&
          Math.hypot(
            e.clientX - downInfoRef.current.x,
            e.clientY - downInfoRef.current.y,
          ) > 8
        ) {
          downInfoRef.current.moved = true;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (dist < Math.max(8, Math.min(rect.width, rect.height) * 0.14)) {
          prevAngleRef.current = null;
          return;
        }
        const curAngle = pointerAngleFromCenter(e.clientX, e.clientY, cx, cy);
        if (prevAngleRef.current !== null) {
          const baseDeltaNorm = computeEncoderAngleDelta({
            prevAngleRad: prevAngleRef.current,
            nextAngleRad: curAngle,
            fine: false,
          });
          const { clicks, remainingNorm } = consumeEncoderDetents({
            pendingNorm: pendingDeltaRef.current,
            baseDeltaNorm,
          });
          pendingDeltaRef.current = remainingNorm;
          if (clicks !== 0) {
            advanceClicksRef.current(clicks, true);
          }
        }
        prevAngleRef.current = curAngle;
      }}
      onPointerUp={(e) => {
        if (!isMatchingPointer(pointerIdRef.current, e.pointerId)) return;
        const down = downInfoRef.current;
        pointerIdRef.current = null;
        prevAngleRef.current = null;
        downInfoRef.current = null;
        pendingDeltaRef.current = 0;
        setSpinning(false);

        if (!locked && !empty && onReset && down && !down.moved) {
          const now = performance.now();
          const prev = lastTapRef.current;
          if (
            prev &&
            now - prev.time <= 320 &&
            Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 28
          ) {
            lastTapRef.current = null;
            wheelDegRef.current = 0;
            if (ringRef.current) {
              ringRef.current.style.transform = "rotate(0deg)";
            }
            triggerHapticTap();
            onReset();
          } else {
            lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
          }
        }
      }}
      onPointerCancel={(e) => {
        if (isMatchingPointer(pointerIdRef.current, e.pointerId)) {
          pointerIdRef.current = null;
          prevAngleRef.current = null;
          downInfoRef.current = null;
          pendingDeltaRef.current = 0;
          setSpinning(false);
        }
      }}
      onKeyDown={(e) => {
        if (locked) return;
        // Mimic grandMA2 Push & Turn (Shift = 5x speed multiplier)
        const clicks = e.shiftKey ? 5 : 1;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault();
          advanceClicksRef.current(clicks, false);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault();
          advanceClicksRef.current(-clicks, false);
        }
      }}
      data-spinning={spinning && !locked && !empty ? "true" : "false"}
      data-locked={locked ? "true" : "false"}
      data-empty={empty ? "true" : "false"}
      className={`ma2-enc-shell touch-none select-none relative flex aspect-square items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-amber-300 ${
        locked
          ? "cursor-not-allowed opacity-60"
          : empty
            ? "cursor-grab active:cursor-grabbing opacity-35"
            : "cursor-grab active:cursor-grabbing"
      } ${className}`}
    >
      {/* Rotating machined outer ring + sculpted dimple indicator (direct GPU transform, zero React lag) */}
      <div
        ref={ringRef}
        className="pointer-events-none absolute inset-0 rounded-full will-change-transform"
        style={{ transform: `rotate(${initialDeg}deg)` }}
      >
        <div className="ma2-enc-track absolute inset-0 rounded-full" />
        <span
          className={`relative mx-auto mt-[3.6%] block aspect-square w-[5.4%] min-w-[5px] max-w-[9px] rounded-full transition-colors ${
            locked
              ? "bg-red-400 shadow-[0_0_6px_rgba(239,68,68,0.85)]"
              : empty
                ? "bg-neutral-500/75"
                : spinning
                  ? "bg-[#fde047] shadow-[0_0_10px_rgba(250,204,21,0.95),0_0_4px_rgba(254,240,138,0.9)]"
                  : "bg-[#facc15]/90 shadow-[0_0_5px_rgba(250,204,21,0.55),inset_0_1px_1px_rgba(254,249,195,0.45)]"
          }`}
        />
      </div>

      {/* Deep black recessed trough groove separating outer & inner dual wheel */}
      <div
        data-locked={locked ? "true" : "false"}
        className="ma2-enc-moat pointer-events-none flex h-[74%] w-[74%] items-center justify-center rounded-full"
      >
        {/* Raised matte-satin inner cap matching physical grandMA3 encoder */}
        <div
          data-locked={locked ? "true" : "false"}
          className="ma2-enc-oled flex h-[86%] w-[86%] flex-col items-center justify-center gap-0.5 rounded-full px-1.5 text-center"
        >
          {subLabel || label ? (
            onHintPress && !locked && !empty ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onHintPress();
                }}
                className={`pointer-events-auto max-w-full truncate cursor-pointer uppercase tracking-[0.16em] leading-none hover:text-[#fde047] transition-colors ${
                  subLabel
                    ? "text-[clamp(10px,1.05vw,13px)] font-semibold text-neutral-400"
                    : "text-[clamp(9px,0.88vw,11px)] font-medium text-neutral-400"
                }`}
              >
                {subLabel ? subLabel : label}
              </button>
            ) : (
              <span
                className={`max-w-full truncate uppercase tracking-[0.16em] leading-none ${
                  subLabel
                    ? "text-[clamp(10px,1.05vw,13px)] font-semibold text-neutral-400"
                    : "text-[clamp(9px,0.88vw,11px)] font-medium text-neutral-400"
                }`}
              >
                {subLabel ? subLabel : label}
              </span>
            )
          ) : null}
          {valueLabel ? (
            <span
              className={`max-w-full truncate font-mono tabular-nums text-[clamp(14px,1.6vw,21px)] font-bold leading-tight ${
                valueLabel === "LOCKED" ? "text-red-300" : "text-neutral-50"
              }`}
            >
              {valueLabel}
            </span>
          ) : null}
          {hintLabel ? (
            onHintPress && !locked && !empty ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onHintPress();
                }}
                className="pointer-events-auto max-w-full truncate cursor-pointer rounded px-1 font-sans text-[clamp(10px,1vw,13px)] font-semibold leading-tight text-[#fde047] hover:bg-[#fde047]/15 transition-colors"
              >
                {hintLabel}
              </button>
            ) : (
              <span className="max-w-full truncate font-sans text-[clamp(10px,1vw,13px)] font-semibold leading-tight text-[#fde047]">
                {hintLabel}
              </span>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface Ma2PanTiltPadProps {
  pan: number;
  tilt: number;
  panLocked: boolean;
  tiltLocked: boolean;
  panInverted: boolean;
  tiltInverted: boolean;
  precision: EncoderPrecision;
  locked?: boolean;
  className?: string;
  onTogglePanLock: () => void;
  onToggleTiltLock: () => void;
  onTogglePanInvert: () => void;
  onToggleTiltInvert: () => void;
  onMove: (nextPan: number, nextTilt: number) => void;
  onRelativeDelta?: (dxNorm: number, dyNorm: number) => void;
  onReset: () => void;
}

export function Ma2PanTiltPad({
  pan,
  tilt,
  panLocked,
  tiltLocked,
  panInverted,
  tiltInverted,
  precision,
  locked = false,
  className = "",
  onTogglePanLock,
  onToggleTiltLock,
  onTogglePanInvert,
  onToggleTiltInvert,
  onMove,
  onRelativeDelta,
  onReset,
}: Ma2PanTiltPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const prevPosRef = useRef<{ x: number; y: number } | null>(null);
  const [padMode, setPadMode] = useState<"rel" | "abs">("rel");
  const scale = precision === "ultra" ? 0.15 : precision === "fine" ? 0.4 : 1;

  const puckLeftPct = ((pan + 1) / 2) * 100;
  const puckTopPct = ((1 - tilt) / 2) * 100;

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-[6px] border border-[#9A6414] bg-[#060606] ${
        locked ? "opacity-75" : ""
      } ${className}`}
    >
      {/* Top strip: mode + invert controls (kept outside the XY drag area) */}
      <div className="flex shrink-0 items-center justify-between gap-1 border-b border-[#9A6414]/40 bg-[#0b0a07] px-1.5 py-1">
        <button
          type="button"
          onClick={() => setPadMode((m) => (m === "rel" ? "abs" : "rel"))}
          title={
            padMode === "rel"
              ? "Mode Relatif (mengubah dari nilai terakhir console)"
              : "Mode Absolut (lompat ke sudut koordinat pad)"
          }
          className={`min-h-[30px] min-w-[44px] rounded border px-2 py-0.5 text-[10px] font-bold transition-colors ${
            padMode === "rel"
              ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
              : "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
          }`}
        >
          {padMode === "rel" ? "REL" : "ABS"}
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onTogglePanInvert}
            className={`min-h-[30px] rounded border px-2 py-0.5 text-[10px] leading-none transition-colors ${
              panInverted
                ? "border-amber-400 bg-amber-500/35 font-semibold text-amber-100"
                : "border-[#9A6414]/45 bg-[#12100a] text-[#f59e0b]/90 hover:bg-amber-500/15"
            }`}
          >
            Pan Inv
          </button>
          <button
            type="button"
            onClick={onToggleTiltInvert}
            className={`min-h-[30px] rounded border px-2 py-0.5 text-[10px] leading-none transition-colors ${
              tiltInverted
                ? "border-amber-400 bg-amber-500/35 font-semibold text-amber-100"
                : "border-[#9A6414]/45 bg-[#12100a] text-[#f59e0b]/90 hover:bg-amber-500/15"
            }`}
          >
            Tilt Inv
          </button>
        </div>
      </div>

      {/* Clean central XY drag canvas (zero floating buttons inside) */}
      <div
        ref={padRef}
        role="application"
        tabIndex={locked ? -1 : 0}
        aria-label="Pan Tilt XY Pad"
        aria-disabled={locked || undefined}
        onKeyDown={(e) => {
          if (locked) return;
          const step = (e.shiftKey ? 0.08 : 0.03) * scale;
          let dx = 0;
          let dy = 0;
          if (e.key === "ArrowLeft" && !panLocked) dx = -step;
          else if (e.key === "ArrowRight" && !panLocked) dx = step;
          else if (e.key === "ArrowUp" && !tiltLocked) dy = step;
          else if (e.key === "ArrowDown" && !tiltLocked) dy = -step;
          else return;

          e.preventDefault();
          if (padMode === "rel" && onRelativeDelta) {
            onRelativeDelta(dx, dy);
          } else {
            onMove(
              Math.max(-1, Math.min(1, pan + dx)),
              Math.max(-1, Math.min(1, tilt + dy)),
            );
          }
        }}
        onPointerDown={(e) => {
          if (!shouldAcceptPointerDown(e.pointerType, e.button, locked)) return;
          if (pointerIdRef.current !== null) return;
          e.preventDefault();
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          prevPosRef.current = { x: e.clientX, y: e.clientY };

          if (padMode === "abs") {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              const rawPan = ((e.clientX - rect.left) / rect.width) * 2 - 1;
              const rawTilt = 1 - ((e.clientY - rect.top) / rect.height) * 2;
              const nextPan = panLocked ? pan : Math.max(-1, Math.min(1, rawPan));
              const nextTilt = tiltLocked ? tilt : Math.max(-1, Math.min(1, rawTilt));
              onMove(nextPan, nextTilt);
            }
          }
        }}
        onPointerMove={(e) => {
          if (locked || !isMatchingPointer(pointerIdRef.current, e.pointerId)) {
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          if (!rect.width || !rect.height) return;

          if (padMode === "abs") {
            const rawPan = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const rawTilt = 1 - ((e.clientY - rect.top) / rect.height) * 2;
            const nextPan = panLocked ? pan : Math.max(-1, Math.min(1, rawPan));
            const nextTilt = tiltLocked ? tilt : Math.max(-1, Math.min(1, rawTilt));
            onMove(nextPan, nextTilt);
          } else if (prevPosRef.current) {
            const rawDx = ((e.clientX - prevPosRef.current.x) / rect.width) * 2 * scale;
            const rawDy = -((e.clientY - prevPosRef.current.y) / rect.height) * 2 * scale;
            const dx = panLocked ? 0 : rawDx;
            const dy = tiltLocked ? 0 : rawDy;
            if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005) {
              if (onRelativeDelta) {
                onRelativeDelta(dx, dy);
              } else {
                onMove(
                  Math.max(-1, Math.min(1, pan + dx)),
                  Math.max(-1, Math.min(1, tilt + dy)),
                );
              }
            }
          }
          prevPosRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          if (!isMatchingPointer(pointerIdRef.current, e.pointerId)) return;
          pointerIdRef.current = null;
          prevPosRef.current = null;
        }}
        onPointerCancel={(e) => {
          if (isMatchingPointer(pointerIdRef.current, e.pointerId)) {
            pointerIdRef.current = null;
            prevPosRef.current = null;
          }
        }}
        className={`touch-none select-none relative flex-1 min-h-[160px] overflow-hidden bg-[#060606] focus-visible:outline-2 focus-visible:outline-amber-300 ${
          locked ? "cursor-not-allowed" : "cursor-crosshair"
        }`}
      >
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#8c5a12]"
          style={{ left: `${puckLeftPct}%` }}
        />
        <div
          className="pointer-events-none absolute right-0 left-0 h-px bg-[#8c5a12]"
          style={{ top: `${puckTopPct}%` }}
        />
        <div
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f59e0b] shadow-[0_0_12px_#f59e0b]"
          style={{ left: `${puckLeftPct}%`, top: `${puckTopPct}%` }}
        />
      </div>

      {/* Bottom strip: axis locks + reset */}
      <div className="flex shrink-0 items-center justify-between gap-1 border-t border-[#9A6414]/40 bg-[#0b0a07] px-1.5 py-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onTogglePanLock}
            title={panLocked ? "Buka kunci sumbu Pan" : "Kunci sumbu Pan"}
            className={`flex min-h-[30px] items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
              panLocked
                ? "border-red-400 bg-red-900/70 text-red-100"
                : "border-[#9A6414]/45 bg-[#12100a] text-[#f59e0b] hover:bg-amber-500/15"
            }`}
          >
            <span>Pan</span>
            {panLocked ? (
              <Lock className="size-3 text-red-200" />
            ) : (
              <LockOpen className="size-3 text-[#f59e0b]" />
            )}
          </button>
          <button
            type="button"
            onClick={onToggleTiltLock}
            title={tiltLocked ? "Buka kunci sumbu Tilt" : "Kunci sumbu Tilt"}
            className={`flex min-h-[30px] items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
              tiltLocked
                ? "border-red-400 bg-red-900/70 text-red-100"
                : "border-[#9A6414]/45 bg-[#12100a] text-[#f59e0b] hover:bg-amber-500/15"
            }`}
          >
            <span>Tilt</span>
            {tiltLocked ? (
              <Lock className="size-3 text-red-200" />
            ) : (
              <LockOpen className="size-3 text-[#f59e0b]" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="min-h-[30px] rounded border border-red-500/45 bg-red-950/60 px-2.5 py-0.5 text-[10px] font-medium leading-none text-red-200 hover:bg-red-900/70"
        >
          Reset
        </button>
      </div>
    </div>
  );
}

const FOCUS_TABS: Array<{ id: Ma2PageId; label: string; sub?: string }> = [
  { id: "layout-view", label: "Layout", sub: "View" },
  { id: "pos-maker", label: "Pos", sub: "Maker" },
  { id: "pos-presets", label: "Pos", sub: "Presets" },
  { id: "encoder", label: "Encoder" },
];

const STATUS_DOT_COLOR: Record<ConsoleStatusTone, string> = {
  connected: "bg-emerald-400 shadow-[0_0_8px_#34d399]",
  reconnecting: "bg-amber-400 animate-pulse shadow-[0_0_8px_#fbbf24]",
  sim: "bg-amber-400 shadow-[0_0_8px_#fbbf24]",
  offline: "bg-red-500 animate-pulse shadow-[0_0_10px_#ef4444]",
};

function useClock(): string {
  const [clock, setClock] = useState("00:00");
  useEffect(() => {
    const update = () => {
      setClock(
        new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
    };
    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, []);
  return clock;
}

export function Ma2MobileNav({
  activePage,
  onSelectPage,
  statusTone,
  statusLabel,
  artnetActive = false,
  onOpenSettings,
  locked,
  onToggleLock,
}: {
  activePage: Ma2PageId;
  onSelectPage: (page: Ma2PageId) => void;
  statusTone: ConsoleStatusTone;
  statusLabel: string;
  artnetActive?: boolean;
  onOpenSettings: () => void;
  locked: boolean;
  onToggleLock: () => void;
}) {
  return (
    <nav
      aria-label="Navigasi Fokus Mobile"
      className="ma2-mobile-nav-wrap safe-px safe-pt flex md:hidden w-full items-center gap-1 border-b border-neutral-900 bg-[#050507] pb-1.5"
    >
      <div className="grid flex-1 grid-cols-4 gap-0.5 sm:gap-1">
        {FOCUS_TABS.map((tab) => {
          const isActive = activePage === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectPage(tab.id)}
              className={`min-h-[40px] truncate rounded-[5px] border px-0.5 sm:px-1 text-[10.5px] sm:text-[11px] font-semibold leading-tight transition-colors ${
                isActive
                  ? "border-[#fde047] bg-[#facc15] text-black"
                  : "border-[#6b6314] bg-[#1d1c05] text-[#f59e0b]"
              }`}
            >
              {tab.id === "layout-view"
                ? "Layout"
                : tab.id === "pos-maker"
                  ? "Maker"
                  : tab.id === "pos-presets"
                    ? "Presets"
                    : "Encoder"}
            </button>
          );
        })}
      </div>

      {/* Option B ambient status readout (MA2 + DMX OFF/LIVE) — opens Koneksi / Cmd / Log modal */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Pengaturan Koneksi dan Command Line"
        title={`${statusLabel} · Art-Net ${artnetActive ? "LIVE" : "OFF"} — Koneksi / Command Line / Riwayat`}
        className="flex h-[40px] shrink-0 cursor-pointer flex-col items-end justify-center gap-0.5 rounded-[5px] px-1.5 leading-tight transition-colors hover:bg-white/5"
      >
        <span
          className={`flex items-center gap-1 text-[10px] font-bold tracking-wide ${
            statusTone === "offline"
              ? "text-red-400"
              : statusTone === "connected"
                ? "text-emerald-300"
                : "text-amber-300"
          }`}
        >
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_COLOR[statusTone]}`} />
          <span>{statusLabel}</span>
        </span>
        <span
          className={`text-[9px] font-semibold uppercase tracking-wider ${
            artnetActive
              ? "text-emerald-400/90"
              : statusTone === "offline"
                ? "text-zinc-500"
                : "text-amber-400"
          }`}
        >
          {artnetActive ? "DMX" : statusTone === "offline" ? "NO DMX" : "DMX OFF"}
        </span>
      </button>

      <button
        type="button"
        onClick={onToggleLock}
        aria-label={locked ? "Buka Kunci Konsol" : "Kunci Konsol"}
        title={locked ? "Buka Kunci Konsol" : "Kunci Konsol"}
        className={`flex h-[40px] w-[38px] shrink-0 items-center justify-center rounded-[5px] border ${
          locked
            ? "border-[#f59e0b] bg-[#573806] text-[#fde047]"
            : "border-[#991b1b] bg-[#3b0707] text-[#fca5a5]"
        }`}
      >
        {locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
      </button>
    </nav>
  );
}

interface Ma2SidebarProps {
  activePage: Ma2PageId;
  onSelectPage: (page: Ma2PageId) => void;
  statusTone: ConsoleStatusTone;
  statusLabel: string;
  artnetActive?: boolean;
  onOpenSettings: () => void;
  locked: boolean;
  onToggleLock: () => void;
}

export function Ma2Sidebar({
  activePage,
  onSelectPage,
  statusTone,
  statusLabel,
  artnetActive = false,
  onOpenSettings,
  locked,
  onToggleLock,
}: Ma2SidebarProps) {
  const clock = useClock();

  return (
    <aside
      aria-label="Navigasi Fokus grandMA2"
      className="ma2-sidebar-wrap hidden md:flex h-full w-[clamp(74px,9vw,108px)] shrink-0 flex-col justify-between gap-1.5"
    >
      {/* Top: Clock + Combined MA2 & Art-Net DMX Status (tap to open Koneksi / Cmd / Log) */}
      <button
        type="button"
        onClick={onOpenSettings}
        title={`${statusLabel} · Art-Net ${artnetActive ? "LIVE" : "OFF"} — Tap untuk Koneksi / Command Line / Log`}
        aria-label={`${statusLabel} dan Art-Net ${artnetActive ? "aktif" : "mati"} — Buka Koneksi dan Command Line`}
        className={`flex h-[13%] min-h-[44px] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[5px] border px-1 transition-colors ${
          statusTone === "offline"
            ? "border-red-500/80 bg-red-950/70 hover:bg-red-900/70"
            : statusTone === "sim"
              ? "border-amber-500/65 bg-amber-950/35 hover:bg-amber-900/40"
              : statusTone === "reconnecting"
                ? "border-amber-400/75 bg-amber-950/45 hover:bg-amber-900/50"
                : artnetActive
                  ? "border-emerald-500/50 bg-[#07110c] hover:bg-[#0c1c14]"
                  : "border-amber-500/65 bg-[#120e05] hover:bg-[#1e1708]"
        }`}
      >
        <span className="font-mono text-[clamp(13px,1.55vw,21px)] leading-none text-[#f59e0b]">
          {clock}
        </span>
        <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[clamp(8px,0.72vw,9.5px)] font-bold uppercase leading-none tracking-wide">
          <span
            className={`flex items-center gap-0.5 ${
              statusTone === "offline"
                ? "text-red-400"
                : statusTone === "connected"
                  ? "text-emerald-300"
                  : "text-amber-300"
            }`}
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_COLOR[statusTone]}`} />
            <span>{statusLabel}</span>
          </span>
          <span
            className={
              artnetActive
                ? "text-emerald-400/90"
                : statusTone === "offline"
                  ? "text-zinc-500"
                  : "text-amber-400"
            }
          >
            {artnetActive ? "DMX" : statusTone === "offline" ? "NO DMX" : "DMX OFF"}
          </span>
        </span>
      </button>

      {/* Middle: 4 Large Focus Tabs */}
      <div className="flex flex-1 min-h-0 flex-col gap-1.5">
        {FOCUS_TABS.map((tab) => {
          const isActive = activePage === tab.id;
          return (
            <Ma2KeyButton
              key={tab.id}
              label={tab.label}
              subLabel={tab.sub}
              variant={isActive ? "yellowTab" : "olive"}
              onPress={() => onSelectPage(tab.id)}
              className="flex-1 min-h-0"
            />
          );
        })}
      </div>

      {/* Bottom: Lock Console */}
      <Ma2KeyButton
        label={locked ? "LOCKED" : "LOCK"}
        variant="red"
        active={locked}
        onPress={onToggleLock}
        title={locked ? "Buka Kunci Konsol" : "Kunci Permukaan Konsol"}
        className="h-[13%] min-h-[44px] w-full"
      >
        <span className="text-[clamp(9px,0.9vw,12px)] font-semibold">
          {locked ? "LOCKED" : "LOCK"}
        </span>
        {locked ? (
          <Lock className="mt-0.5 size-3.5" />
        ) : (
          <LockOpen className="mt-0.5 size-3.5" />
        )}
      </Ma2KeyButton>
    </aside>
  );
}
