"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { clamp01, computeEncoderAngleDelta, pointerAngleFromCenter } from "@/lib/fader-rotary-math";

export type Ma2PageId =
  | "main"
  | "layout-view"
  | "pos-maker"
  | "pos-presets"
  | "encoder"
  | "exec-1-15"
  | "exec-16-30"
  | "actions-buttons"
  | "masters";

export type EncoderPrecision = "normal" | "fine" | "ultra";
export type ExecBankTheme = "dynamic" | "fixed";

export type KeyVariant =
  | "dark"
  | "olive"
  | "blue"
  | "red"
  | "amberActive"
  | "yellowTab";

const KEY_VARIANT_STYLES: Record<KeyVariant, string> = {
  dark: "border-[#9A6414] bg-[#0e0e0e] text-[#f59e0b] hover:bg-[#1a160c]",
  olive: "border-[#6b6314] bg-[#1d1c05] text-[#f59e0b] hover:bg-[#2a2809]",
  blue: "border-[#2563eb] bg-[#0a1c52] text-[#f59e0b] hover:bg-[#10296e]",
  red: "border-[#991b1b] bg-[#3b0707] text-[#fca5a5] hover:bg-[#520a0a]",
  amberActive:
    "border-[#f59e0b] bg-[#573806] text-[#fde047] shadow-[0_0_10px_rgba(245,158,11,0.35)]",
  yellowTab:
    "border-[#fde047] bg-[#facc15] text-[#111111] font-semibold shadow-[0_0_12px_rgba(250,204,21,0.45)]",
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

  const effectiveVariant: KeyVariant = active
    ? variant === "blue"
      ? "amberActive"
      : "amberActive"
    : variant;

  return (
    <button
      type="button"
      title={title ?? label}
      aria-pressed={active || pressed}
      aria-disabled={locked || undefined}
      onPointerDown={(e) => {
        if (locked) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setPressed(true);
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate(10);
        }
        onPress?.();
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        setPressed(false);
        onRelease?.();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        setPressed(false);
      }}
      onKeyDown={(e) => {
        if (locked) return;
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
      className={`touch-none select-none flex flex-col items-center justify-center rounded-[5px] border text-center leading-tight transition-transform duration-75 focus-visible:outline-2 focus-visible:outline-amber-300 ${
        KEY_VARIANT_STYLES[effectiveVariant]
      } ${pressed ? "scale-[0.96] brightness-125" : ""} ${
        locked ? "cursor-not-allowed opacity-75" : "cursor-pointer"
      } ${className}`}
    >
      {children ?? (
        <>
          <span className="px-1 text-[clamp(11px,1.15vw,15px)] font-medium tracking-tight">
            {label}
          </span>
          {subLabel ? (
            <span className="text-[clamp(9px,0.85vw,11px)] opacity-85">
              {subLabel}
            </span>
          ) : null}
        </>
      )}
    </button>
  );
}

interface Ma2VerticalFaderProps {
  label: string;
  value: number;
  theme?: ExecBankTheme;
  showLabel?: boolean;
  locked?: boolean;
  className?: string;
  onChange: (next: number) => void;
  onCommit?: (next: number) => void;
}

export function Ma2VerticalFader({
  label,
  value,
  theme = "dynamic",
  showLabel = true,
  locked = false,
  className = "",
  onChange,
  onCommit,
}: Ma2VerticalFaderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return valueRef.current;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return valueRef.current;
    const ratio = clamp01(1 - (clientY - rect.top) / rect.height);
    onChange(ratio);
    return ratio;
  };

  const pct = Math.round(clamp01(value) * 100);
  const fillClass = theme === "fixed" ? "bg-[#1a3488]" : "bg-[#6b4208]";
  const capClass = theme === "fixed" ? "bg-[#4f83ff]" : "bg-[#f59e0b]";
  const borderClass =
    theme === "fixed" ? "border-[#1d4ed8]" : "border-[#9A6414]";

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct}%`}
      aria-disabled={locked || undefined}
      onPointerDown={(e) => {
        if (locked) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setDragging(true);
        const next = updateFromClientY(e.clientY);
        onCommit?.(next);
      }}
      onPointerMove={(e) => {
        if (locked || pointerIdRef.current !== e.pointerId) return;
        const next = updateFromClientY(e.clientY);
        onCommit?.(next);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        setDragging(false);
        const next = updateFromClientY(e.clientY);
        onCommit?.(next);
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current === e.pointerId) {
          pointerIdRef.current = null;
          setDragging(false);
        }
      }}
      onKeyDown={(e) => {
        if (locked) return;
        const step = e.shiftKey ? 0.1 : 0.05;
        let next: number | null = null;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") next = clamp01(value + step);
        else if (e.key === "ArrowDown" || e.key === "ArrowLeft") next = clamp01(value - step);
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = 1;
        if (next !== null) {
          e.preventDefault();
          onChange(next);
          onCommit?.(next);
        }
      }}
      className={`touch-none select-none group relative overflow-hidden rounded-[5px] border bg-[#030303] focus-visible:outline-2 focus-visible:outline-amber-300 ${borderClass} ${
        locked ? "cursor-not-allowed opacity-75" : "cursor-ns-resize"
      } ${className}`}
    >
      {showLabel ? (
        <span className="pointer-events-none absolute top-2 left-0 right-0 z-10 text-center text-[clamp(9px,0.9vw,12px)] text-neutral-300">
          {label}
        </span>
      ) : null}

      <div
        className={`pointer-events-none absolute right-0 bottom-0 left-0 ${fillClass}`}
        style={{ height: `${pct}%` }}
      >
        <div className={`h-[6px] w-full rounded-t-[3px] ${capClass}`} />
      </div>

      <span
        className={`pointer-events-none absolute right-1 bottom-1 z-10 rounded bg-black/75 px-1 font-mono text-[9px] text-amber-200 transition-opacity ${
          dragging ? "opacity-100" : "opacity-0 group-hover:opacity-90"
        }`}
      >
        {pct}
      </span>
    </div>
  );
}

interface Ma2RotaryEncoderProps {
  label: string;
  subLabel?: string;
  value: number;
  precision?: EncoderPrecision;
  locked?: boolean;
  className?: string;
  onStep: (deltaNormalized: number, nextValue: number) => void;
}

export function Ma2RotaryEncoder({
  label,
  subLabel,
  value,
  precision = "normal",
  locked = false,
  className = "",
  onStep,
}: Ma2RotaryEncoderProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const prevAngleRef = useRef<number | null>(null);
  const [isTurning, setIsTurning] = useState(false);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const scale = precision === "ultra" ? 0.08 : precision === "fine" ? 0.3 : 1;
  const dotAngleDeg = value * 360 - 90;

  const onStepRef = useRef(onStep);
  const scaleRef = useRef(scale);
  const lockedRef = useRef(locked);
  useEffect(() => {
    onStepRef.current = onStep;
    scaleRef.current = scale;
    lockedRef.current = locked;
  }, [onStep, scale, locked]);

  useEffect(() => {
    const el = wheelRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (lockedRef.current) return;
      e.preventDefault();
      const deltaNorm = -Math.sign(e.deltaY) * 0.02 * scaleRef.current;
      const nextVal = ((valueRef.current + deltaNorm) % 1 + 1) % 1;
      valueRef.current = nextVal;
      onStepRef.current(deltaNorm, nextVal);
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  return (
    <div
      ref={wheelRef}
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={`Encoder ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamp01(value) * 100)}
      aria-disabled={locked || undefined}
      onPointerDown={(e) => {
        if (locked) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        prevAngleRef.current = pointerAngleFromCenter(
          e.clientX,
          e.clientY,
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        pointerIdRef.current = e.pointerId;
        setIsTurning(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (locked || pointerIdRef.current !== e.pointerId) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const curAngle = pointerAngleFromCenter(
          e.clientX,
          e.clientY,
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        if (prevAngleRef.current !== null) {
          const baseDeltaNorm = computeEncoderAngleDelta({
            prevAngleRad: prevAngleRef.current,
            nextAngleRad: curAngle,
            fine: false,
          });
          // Gate only raw angle noise before precision scaling so Fine/Ultra stays responsive
          if (Math.abs(baseDeltaNorm) > 0.0004) {
            const deltaNorm = baseDeltaNorm * scale;
            const nextVal = ((valueRef.current + deltaNorm) % 1 + 1) % 1;
            valueRef.current = nextVal;
            onStep(deltaNorm, nextVal);
          }
        }
        prevAngleRef.current = curAngle;
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        prevAngleRef.current = null;
        setIsTurning(false);
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current === e.pointerId) {
          pointerIdRef.current = null;
          prevAngleRef.current = null;
          setIsTurning(false);
        }
      }}
      onKeyDown={(e) => {
        if (locked) return;
        const step = (e.shiftKey ? 0.05 : 0.02) * scale;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault();
          const nextVal = ((valueRef.current + step) % 1 + 1) % 1;
          valueRef.current = nextVal;
          onStep(step, nextVal);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault();
          const nextVal = ((valueRef.current - step) % 1 + 1) % 1;
          valueRef.current = nextVal;
          onStep(-step, nextVal);
        }
      }}
      className={`touch-none select-none relative flex aspect-square items-center justify-center rounded-full border-2 bg-[#402604] shadow-inner transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
        isTurning
          ? "border-[#fde047] shadow-[0_0_16px_rgba(250,204,21,0.4)]"
          : "border-[#92580a]"
      } ${
        locked ? "cursor-not-allowed opacity-75" : "cursor-grab active:cursor-grabbing"
      } ${className}`}
    >
      {/* Rotating indicator dot on outer track */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ transform: `rotate(${dotAngleDeg}deg)` }}
      >
        <div
          className={`mx-auto mt-[8%] rounded-full transition-transform ${
            isTurning
              ? "h-3 w-3 scale-110 bg-[#fde047] shadow-[0_0_12px_#fde047]"
              : "h-2.5 w-2.5 bg-[#fb923c] shadow-[0_0_8px_#fb923c]"
          }`}
        />
      </div>

      {/* Inner black hub matching TouchOSC concentric look */}
      <div className="pointer-events-none flex h-[54%] w-[54%] flex-col items-center justify-center rounded-full border border-[#92580a] bg-[#060606] text-center">
        <span className="text-[clamp(14px,2vw,28px)] font-normal tracking-wide text-[#f59e0b]">
          {label}
        </span>
        {subLabel ? (
          <span className="px-1 font-mono text-[10px] leading-tight text-amber-200/85">
            {subLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}

interface Ma2PanTiltPadProps {
  pan: number; // -1..1 visual puck position
  tilt: number; // -1..1 visual puck position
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
      ref={padRef}
      onPointerDown={(e) => {
        if (locked) return;
        if ((e.target as HTMLElement).closest("button")) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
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
        if (locked || pointerIdRef.current !== e.pointerId) return;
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
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        prevPosRef.current = null;
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current === e.pointerId) {
          pointerIdRef.current = null;
          prevPosRef.current = null;
        }
      }}
      className={`touch-none select-none relative overflow-hidden rounded-[6px] border border-[#9A6414] bg-[#060606] ${
        locked ? "cursor-not-allowed opacity-75" : "cursor-crosshair"
      } ${className}`}
    >
      {/* Rel / Abs toggle pill (top-left) */}
      <button
        type="button"
        onClick={() => setPadMode((m) => (m === "rel" ? "abs" : "rel"))}
        title={
          padMode === "rel"
            ? "Mode Relatif (mengubah dari nilai terakhir console)"
            : "Mode Absolut (lompat ke sudut koordinat pad)"
        }
        className={`absolute top-1.5 left-1.5 z-10 min-h-[30px] rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors ${
          padMode === "rel"
            ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
            : "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
        }`}
      >
        {padMode === "rel" ? "REL" : "ABS"}
      </button>
      {/* Crosshair Axes */}
      <div
        className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#8c5a12]"
        style={{ left: `${puckLeftPct}%` }}
      />
      <div
        className="pointer-events-none absolute right-0 left-0 h-px bg-[#8c5a12]"
        style={{ top: `${puckTopPct}%` }}
      />

      {/* Glowing Amber Puck */}
      <div
        className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f59e0b] shadow-[0_0_12px_#f59e0b]"
        style={{ left: `${puckLeftPct}%`, top: `${puckTopPct}%` }}
      />

      {/* Tilt Invert button (top-center) */}
      <button
        type="button"
        onClick={onToggleTiltInvert}
        className={`absolute top-1.5 left-1/2 -translate-x-1/2 rounded-md px-2.5 py-1 text-[10px] leading-tight transition-colors ${
          tiltInverted
            ? "bg-amber-500/35 font-semibold text-amber-200"
            : "text-[#f59e0b]/95 hover:bg-amber-500/15"
        }`}
      >
        Tilt Invert
      </button>

      {/* Pan Invert button (mid-left) */}
      <button
        type="button"
        onClick={onTogglePanInvert}
        className={`absolute top-1/2 left-1.5 -translate-y-1/2 rounded-md px-2 py-1.5 text-left text-[10px] leading-tight transition-colors ${
          panInverted
            ? "bg-amber-500/35 font-semibold text-amber-200"
            : "text-[#f59e0b]/95 hover:bg-amber-500/15"
        }`}
      >
        Pan
        <br />
        Invert
      </button>

      {/* Pan + lock toggle (mid-right) */}
      <button
        type="button"
        onClick={onTogglePanLock}
        title={panLocked ? "Buka kunci sumbu Pan" : "Kunci sumbu Pan"}
        className="absolute top-1/2 right-1.5 flex -translate-y-1/2 flex-col items-center rounded-md px-2 py-1.5 text-xs font-medium text-[#f59e0b] hover:bg-amber-500/15"
      >
        <span>Pan</span>
        {panLocked ? (
          <Lock className="mt-0.5 size-3.5 text-red-400" />
        ) : (
          <LockOpen className="mt-0.5 size-3.5 text-[#f59e0b]" />
        )}
      </button>

      {/* Tilt + lock toggle (bottom-center) */}
      <button
        type="button"
        onClick={onToggleTiltLock}
        title={tiltLocked ? "Buka kunci sumbu Tilt" : "Kunci sumbu Tilt"}
        className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[#f59e0b] hover:bg-amber-500/15"
      >
        <span>Tilt</span>
        {tiltLocked ? (
          <Lock className="size-3.5 text-red-400" />
        ) : (
          <LockOpen className="size-3.5 text-[#f59e0b]" />
        )}
      </button>

      {/* Reset Pan / Tilt (bottom-right red text button) */}
      <button
        type="button"
        onClick={onReset}
        className="absolute right-1.5 bottom-1.5 rounded-md border border-red-500/35 bg-red-950/35 px-2.5 py-1 text-right text-[10px] font-medium leading-tight text-red-400 hover:bg-red-900/45"
      >
        Reset
        <br />
        Pan / Tilt
      </button>
    </div>
  );
}

interface Ma2SidebarProps {
  activePage: Ma2PageId;
  onSelectPage: (page: Ma2PageId) => void;
  execTheme: ExecBankTheme;
  onToggleExecTheme: () => void;
  screenNumber: number;
  onChangeScreen: (delta: number) => void;
  faderPage: number;
  buttonPage: number;
  onChangeFaderPage: (delta: number) => void;
  onChangeButtonPage: (delta: number) => void;
  locked: boolean;
}

const SIDEBAR_TABS: Array<{ id: Ma2PageId; label: string; sub?: string }> = [
  { id: "layout-view", label: "Layout", sub: "View" },
  { id: "pos-maker", label: "Pos", sub: "Maker" },
  { id: "pos-presets", label: "Pos", sub: "Presets" },
  { id: "encoder", label: "Encoder" },
  { id: "exec-1-15", label: "Exec", sub: "1 - 15" },
  { id: "exec-16-30", label: "Exec", sub: "16 - 30" },
  { id: "actions-buttons", label: "Actions", sub: "Buttons" },
  { id: "masters", label: "Masters" },
];

export function Ma2MobileNav({
  activePage,
  onSelectPage,
  execTheme,
  onToggleExecTheme,
}: {
  activePage: Ma2PageId;
  onSelectPage: (page: Ma2PageId) => void;
  execTheme: ExecBankTheme;
  onToggleExecTheme: () => void;
}) {
  const showDynamicToggle =
    activePage === "exec-1-15" ||
    activePage === "exec-16-30" ||
    activePage === "actions-buttons";

  return (
    <nav
      aria-label="Navigasi Mobile TouchOSC"
      className="flex md:hidden w-full items-center gap-1.5 overflow-x-auto border-b border-neutral-800 bg-[#08080a] px-2 py-2"
    >
      <button
        type="button"
        onClick={() => onSelectPage("main")}
        className={`min-h-[42px] shrink-0 rounded-md border px-3.5 text-xs font-semibold ${
          activePage === "main"
            ? "border-[#fde047] bg-[#facc15] text-black"
            : "border-[#6b6314] bg-[#1d1c05] text-[#f59e0b]"
        }`}
      >
        Main
      </button>
      {SIDEBAR_TABS.map((tab) => {
        const isActive = activePage === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectPage(tab.id)}
            className={`min-h-[42px] shrink-0 rounded-md border px-3 text-xs font-semibold whitespace-nowrap ${
              isActive
                ? "border-[#fde047] bg-[#facc15] text-black"
                : "border-[#6b6314] bg-[#1d1c05] text-[#f59e0b]"
            }`}
          >
            {tab.label}
            {tab.sub ? ` ${tab.sub}` : ""}
          </button>
        );
      })}
      {showDynamicToggle ? (
        <button
          type="button"
          onClick={onToggleExecTheme}
          className={`min-h-[42px] shrink-0 rounded-md border px-3 text-xs font-semibold ${
            execTheme === "fixed"
              ? "border-[#f59e0b] bg-[#573806] text-[#fde047]"
              : "border-[#2563eb] bg-[#0a1c52] text-[#f59e0b]"
          }`}
        >
          {execTheme === "fixed" ? "Fixed Page 20" : "Dynamic"}
        </button>
      ) : null}
    </nav>
  );
}

export function Ma2Sidebar({
  activePage,
  onSelectPage,
  execTheme,
  onToggleExecTheme,
  screenNumber,
  onChangeScreen,
  faderPage,
  buttonPage,
  onChangeFaderPage,
  onChangeButtonPage,
  locked,
}: Ma2SidebarProps) {
  const [clock, setClock] = useState("21:20");

  useEffect(() => {
    const updateClock = () => {
      setClock(
        new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 30_000);
    return () => clearInterval(timer);
  }, []);

  const showDynamicToggle =
    activePage === "exec-1-15" ||
    activePage === "exec-16-30" ||
    activePage === "actions-buttons";
  const showFdpg = activePage === "exec-1-15" || activePage === "exec-16-30";
  const showBnpg = activePage === "actions-buttons";

  return (
    <aside
      aria-label="Navigasi halaman TouchOSC"
      className="hidden md:flex h-full w-[clamp(76px,8.5vw,104px)] shrink-0 flex-col justify-between gap-1.5"
    >
      {/* Top-right widget: Dynamic/Fixed toggle OR Clock (click returns to Main) */}
      {showDynamicToggle ? (
        <Ma2KeyButton
          label={execTheme === "fixed" ? "Fixed" : "Dynamic"}
          subLabel={execTheme === "fixed" ? "Page 20" : undefined}
          variant="blue"
          active={execTheme === "fixed"}
          locked={locked}
          onPress={onToggleExecTheme}
          className="h-[10%] min-h-[38px] w-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => onSelectPage("main")}
          title="Kembali ke Main Console"
          className={`flex h-[10%] min-h-[38px] w-full flex-col items-center justify-center rounded-[5px] border px-1 transition-colors ${
            activePage === "main"
              ? "border-[#9A6414]/60 bg-[#0b0b0b]"
              : "border-[#9A6414] bg-[#141106] hover:bg-[#221c09]"
          }`}
        >
          <span className="font-mono text-[clamp(14px,1.6vw,21px)] leading-tight text-[#f59e0b]">
            {clock}
          </span>
        </button>
      )}

      {/* Middle 7 Sidebar Tabs */}
      <div className="flex flex-1 flex-col gap-1">
        {SIDEBAR_TABS.map((tab) => {
          const isActive = activePage === tab.id;
          return (
            <Ma2KeyButton
              key={tab.id}
              label={tab.label}
              subLabel={tab.sub}
              variant={isActive ? "yellowTab" : "olive"}
              onPress={() => onSelectPage(isActive ? "main" : tab.id)}
              className="flex-1"
            />
          );
        })}
      </div>

      {/* Bottom-right control: Fdpg+/- OR Bnpg+/- OR Screen 1 Up/Down */}
      {showFdpg ? (
        <div className="flex h-[14%] min-h-[54px] flex-col gap-1">
          <Ma2KeyButton
            label="Fdpg+"
            locked={locked}
            onPress={() => onChangeFaderPage(1)}
            className="flex-1"
            title={`Fader Page + (Saat ini Page ${faderPage})`}
          />
          <Ma2KeyButton
            label="Fdpg-"
            locked={locked}
            onPress={() => onChangeFaderPage(-1)}
            className="flex-1"
            title={`Fader Page - (Saat ini Page ${faderPage})`}
          />
        </div>
      ) : showBnpg ? (
        <div className="flex h-[14%] min-h-[54px] flex-col gap-1">
          <Ma2KeyButton
            label="Bnpg+"
            locked={locked}
            onPress={() => onChangeButtonPage(1)}
            className="flex-1"
            title={`Button Page + (Saat ini Page ${buttonPage})`}
          />
          <Ma2KeyButton
            label="Bnpg-"
            locked={locked}
            onPress={() => onChangeButtonPage(-1)}
            className="flex-1"
            title={`Button Page - (Saat ini Page ${buttonPage})`}
          />
        </div>
      ) : (
        <div className="flex h-[14%] min-h-[54px] flex-col rounded-[5px] border border-[#9A6414] bg-[#0b0b0b] p-0.5">
          <button
            type="button"
            disabled={locked}
            onClick={() => onChangeScreen(1)}
            aria-label="Screen Berikutnya"
            className="flex flex-1 items-center justify-center text-[10px] text-[#f59e0b] hover:bg-amber-500/15 disabled:opacity-60"
          >
            ▲
          </button>
          <button
            type="button"
            onClick={() => onSelectPage("main")}
            title="Klik untuk kembali ke halaman Main"
            className="py-0.5 text-center text-[clamp(9px,0.95vw,12px)] text-[#f59e0b] hover:underline"
          >
            Screen {screenNumber}
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => onChangeScreen(-1)}
            aria-label="Screen Sebelumnya"
            className="flex flex-1 items-center justify-center text-[10px] text-[#f59e0b] hover:bg-amber-500/15 disabled:opacity-60"
          >
            ▼
          </button>
        </div>
      )}
    </aside>
  );
}
