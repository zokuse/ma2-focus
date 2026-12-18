"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  computeButtonFeedbackStyles,
  isToggleButton,
  resolveButtonPress,
  resolveButtonRelease,
  toRgbaCss,
} from "@/lib/button-feedback";
import {
  computeControlBoxStyle,
  computeSurfaceScale,
  type SurfaceFitMode,
} from "@/lib/console-geometry";
import {
  clamp01,
  computeAbsoluteFaderValue,
  computeCenteredFillBounds,
  computeEncoderAngleDelta,
  computeRelativeFaderValue,
  pointerAngleFromCenter,
} from "@/lib/fader-rotary-math";
import { computePageVisibilityOverrides } from "@/lib/layout-pages";
import {
  isMatchingPointer,
  MultiNodeCoalescer,
  shouldAcceptPointerDown,
} from "@/lib/pointer-input";
import type { ToscLocalBinding, ToscNode } from "@/types/virtual-console";

export interface ControlInteractionEvent {
  nodeId: string;
  controlName: string;
  controlType: ToscNode["type"];
  action: "press" | "release" | "toggle-on" | "toggle-off" | "fader" | "encoder";
  value: number;
  telnetCommand?: string;
}

export interface ControlTxIndicator {
  nodeId: string;
  status: "SENDING" | "EXECUTED" | "BLOCKED" | "ERROR" | "UNMAPPED";
  seq: number;
}

interface TouchOscSurfaceProps {
  root: ToscNode;
  canvasWidth: number;
  canvasHeight: number;
  activePageId?: string;
  fitMode?: SurfaceFitMode;
  showBounds?: boolean;
  hapticsEnabled?: boolean;
  locked?: boolean;
  txIndicator?: ControlTxIndicator | null;
  onScaleChange?: (scale: number) => void;
  onControlInteract?: (event: ControlInteractionEvent) => void;
}

interface NodeStateMap {
  values: Record<string, number>;
  visibility: Record<string, boolean>;
  textOverrides: Record<string, string>;
}

function collectInitialState(node: ToscNode, acc: NodeStateMap) {
  if (typeof node.values?.x === "number") {
    acc.values[node.id] = node.values.x;
  }
  acc.visibility[node.id] = node.properties.visible !== false;
  if (typeof node.values?.text === "string") {
    acc.textOverrides[node.id] = node.values.text;
  }
  for (const child of node.children ?? []) {
    collectInitialState(child, acc);
  }
}

function buildInitialState(root: ToscNode): NodeStateMap {
  const state: NodeStateMap = {
    values: {},
    visibility: {},
    textOverrides: {},
  };
  collectInitialState(root, state);
  return state;
}

function formatTelnetTemplate(
  template: string | undefined,
  replacements: Record<string, string | number>,
): string | undefined {
  if (!template) return undefined;
  let out = template;
  for (const [k, v] of Object.entries(replacements)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

export function TouchOscSurface({
  root,
  canvasWidth,
  canvasHeight,
  activePageId = "all",
  fitMode = "fit",
  showBounds = false,
  hapticsEnabled = true,
  locked = false,
  txIndicator = null,
  onScaleChange,
  onControlInteract,
}: TouchOscSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const flashTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>(
    {},
  );
  const coalescerRef = useRef<MultiNodeCoalescer<ControlInteractionEvent> | null>(
    null,
  );
  const [viewport, setViewport] = useState({ width: 1024, height: 640 });
  const [state, setState] = useState<NodeStateMap>(() =>
    buildInitialState(root),
  );
  const [activePressIds, setActivePressIds] = useState<Record<string, boolean>>(
    {},
  );
  const [flashingIds, setFlashingIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timers = flashTimersRef.current;
    const coalescer = new MultiNodeCoalescer<ControlInteractionEvent>(35);
    coalescerRef.current = coalescer;
    return () => {
      for (const timer of Object.values(timers)) {
        clearTimeout(timer);
      }
      coalescer.clearAll();
      coalescerRef.current = null;
    };
  }, []);

  const dispatchCoalesced = (ev: ControlInteractionEvent, flush = false) => {
    if (!onControlInteract) return;
    if (!coalescerRef.current) {
      onControlInteract(ev);
      return;
    }
    coalescerRef.current.dispatch(ev.nodeId, ev, onControlInteract, flush);
  };

  const pageVisibilityOverrides = useMemo(() => {
    if (!activePageId || activePageId === "all") return {};
    return computePageVisibilityOverrides(root, activePageId);
  }, [root, activePageId]);

  const triggerReleaseFlash = (nodeId: string) => {
    const existing = flashTimersRef.current[nodeId];
    if (existing) clearTimeout(existing);
    setFlashingIds((prev) => ({ ...prev, [nodeId]: true }));
    flashTimersRef.current[nodeId] = setTimeout(() => {
      setFlashingIds((prev) => ({ ...prev, [nodeId]: false }));
      delete flashTimersRef.current[nodeId];
    }, 140);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateBounds = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      // Reserve vertical room for header/footer chrome in fit mode
      const availH = Math.max(320, window.innerHeight - 220);
      setViewport({ width: rect.width, height: availH });
    };

    updateBounds();
    const observer = new ResizeObserver(updateBounds);
    observer.observe(el);
    window.addEventListener("resize", updateBounds);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateBounds);
    };
  }, []);

  const metrics = useMemo(
    () =>
      computeSurfaceScale(
        viewport.width,
        viewport.height,
        canvasWidth,
        canvasHeight,
        fitMode,
      ),
    [viewport.width, viewport.height, canvasWidth, canvasHeight, fitMode],
  );

  useEffect(() => {
    onScaleChange?.(metrics.scale);
  }, [metrics.scale, onScaleChange]);

  const applyLocalBindings = (
    bindings: ToscLocalBinding[] | undefined,
    nextVal: number,
  ) => {
    if (!bindings || bindings.length === 0) return;
    setState((prev) => {
      const nextVisibility = { ...prev.visibility };
      const nextValues = { ...prev.values };
      const nextTexts = { ...prev.textOverrides };

      for (const b of bindings) {
        if (b.dstType === "PROPERTY" && b.dstVar === "visible") {
          nextVisibility[b.dstId] = nextVal > 0.5;
        } else if (b.dstType === "VALUE" && b.dstVar === "x") {
          const mapped = b.dstId === "fader-grand-master" ? 1 - nextVal : nextVal;
          nextValues[b.dstId] = mapped;
          if (b.dstId === "fader-grand-master") {
            nextTexts["lbl-gm"] = `GRAND ${Math.round(mapped * 100)}%`;
          }
        }
      }

      return {
        values: nextValues,
        visibility: nextVisibility,
        textOverrides: nextTexts,
      };
    });
  };

  const handleFaderChange = (node: ToscNode, nextVal: number, flush = false) => {
    const clamped = clamp01(nextVal);
    const pct = Math.round(clamped * 100);

    setState((prev) => {
      const nextTexts = { ...prev.textOverrides };
      if (node.id === "fader-grand-master") {
        nextTexts["lbl-gm"] = `GRAND ${pct}%`;
      } else if (node.id.startsWith("exec-") && node.id.endsWith("-fader")) {
        const execIdx = node.id.replace("exec-", "").replace("-fader", "");
        nextTexts[`exec-${execIdx}-val`] = `${pct}%`;
      }
      return {
        ...prev,
        values: { ...prev.values, [node.id]: clamped },
        textOverrides: nextTexts,
      };
    });

    dispatchCoalesced(
      {
        nodeId: node.id,
        controlName: node.properties.name,
        controlType: node.type,
        action: "fader",
        value: pct,
        telnetCommand: formatTelnetTemplate(node.telnetPreview?.change, {
          value: pct,
        }),
      },
      flush,
    );
  };

  const handleEncoderDelta = (
    node: ToscNode,
    deltaNorm: number,
    flush = false,
  ) => {
    const current = state.values[node.id] ?? 0;
    const nextVal = clamp01(current + deltaNorm);
    const pct = Math.round(nextVal * 100);
    const stepDelta = Number((deltaNorm * 10).toFixed(2));

    setState((prev) => ({
      ...prev,
      values: { ...prev.values, [node.id]: nextVal },
      textOverrides: {
        ...prev.textOverrides,
        "lbl-encoder-dim": `DIM WHEEL\n${pct}%`,
      },
    }));

    dispatchCoalesced(
      {
        nodeId: node.id,
        controlName: node.properties.name,
        controlType: node.type,
        action: "encoder",
        value: pct,
        telnetCommand: formatTelnetTemplate(node.telnetPreview?.change, {
          delta: stepDelta,
        }),
      },
      flush,
    );
  };

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      className="relative flex w-full justify-center overflow-hidden rounded-xl border border-neutral-800 bg-[#0b0d10] shadow-2xl select-none"
      style={{
        height: `${metrics.scaledHeight}px`,
        WebkitTouchCallout: "none",
        WebkitUserSelect: "none",
      }}
      aria-label="TouchOSC virtual console surface"
    >
      <div
        className="relative shrink-0 overflow-hidden"
        style={{
          width: `${metrics.scaledWidth}px`,
          height: `${metrics.scaledHeight}px`,
        }}
      >
        <div
          className="origin-top-left"
          style={{
            width: `${canvasWidth}px`,
            height: `${canvasHeight}px`,
            transform: `scale(${metrics.scale})`,
          }}
        >
          <RenderToscNode
            node={root}
            state={state}
            visibilityOverrides={pageVisibilityOverrides}
            activePressIds={activePressIds}
            flashingIds={flashingIds}
            parentButtonActive={false}
            showBounds={showBounds}
            locked={locked}
            txIndicator={txIndicator}
            onButtonPress={(node) => {
              const cur = state.values[node.id] ?? 0;
              const transition = resolveButtonPress(
                node.properties.buttonType,
                cur,
                locked,
              );
              if (!transition) return;

              if (hapticsEnabled && typeof navigator !== "undefined") {
                navigator.vibrate?.(12);
              }

              if (transition.isMomentary) {
                setActivePressIds((p) => ({ ...p, [node.id]: true }));
              } else {
                triggerReleaseFlash(node.id);
                applyLocalBindings(node.localBindings, transition.nextValue);
              }

              setState((prev) => ({
                ...prev,
                values: { ...prev.values, [node.id]: transition.nextValue },
              }));

              onControlInteract?.({
                nodeId: node.id,
                controlName: node.properties.name,
                controlType: node.type,
                action: transition.action,
                value: transition.nextValue,
                telnetCommand:
                  transition.action === "toggle-off"
                    ? (node.telnetPreview?.release ?? node.telnetPreview?.press)
                    : node.telnetPreview?.press,
              });
            }}
            onButtonRelease={(node) => {
              const transition = resolveButtonRelease(
                node.properties.buttonType,
                Boolean(activePressIds[node.id]),
              );
              if (!transition) return;

              setActivePressIds((p) => ({ ...p, [node.id]: false }));
              triggerReleaseFlash(node.id);
              setState((prev) => ({
                ...prev,
                values: { ...prev.values, [node.id]: transition.nextValue },
              }));
              if (node.telnetPreview?.release) {
                onControlInteract?.({
                  nodeId: node.id,
                  controlName: node.properties.name,
                  controlType: node.type,
                  action: "release",
                  value: 0,
                  telnetCommand: node.telnetPreview.release,
                });
              }
            }}
            onFaderChange={(node, val, flush) => {
              if (!locked) handleFaderChange(node, val, flush);
            }}
            onEncoderDelta={(node, delta, flush) => {
              if (!locked) handleEncoderDelta(node, delta, flush);
            }}
          />
        </div>
      </div>
    </div>
  );
}

interface RenderToscNodeProps {
  node: ToscNode;
  state: NodeStateMap;
  visibilityOverrides: Record<string, boolean>;
  activePressIds: Record<string, boolean>;
  flashingIds: Record<string, boolean>;
  parentButtonActive: boolean;
  showBounds: boolean;
  locked: boolean;
  txIndicator: ControlTxIndicator | null;
  onButtonPress: (node: ToscNode) => void;
  onButtonRelease: (node: ToscNode) => void;
  onFaderChange: (node: ToscNode, val: number, flush?: boolean) => void;
  onEncoderDelta: (node: ToscNode, delta: number, flush?: boolean) => void;
}

function RenderToscNode({
  node,
  state,
  visibilityOverrides,
  activePressIds,
  flashingIds,
  parentButtonActive,
  showBounds,
  locked,
  txIndicator,
  onButtonPress,
  onButtonRelease,
  onFaderChange,
  onEncoderDelta,
}: RenderToscNodeProps) {
  const isVisible =
    node.id in visibilityOverrides
      ? visibilityOverrides[node.id]
      : (state.visibility[node.id] ?? true);
  if (!isVisible) return null;

  const {
    frame,
    color,
    cornerRadius = 0,
    shape = 1,
    outlineStyle = 0,
  } = node.properties;
  const borderStyle = outlineStyle === 1 ? "dashed" : "solid";
  const borderCss = node.properties.outline
    ? `2px ${borderStyle} ${toRgbaCss(color, 0.85)}`
    : "none";

  const baseStyle = computeControlBoxStyle(frame, cornerRadius, shape);

  if (node.type === "GROUP" || node.type === "GRID" || node.type === "BOX") {
    const isPopupGroup =
      node.type === "GROUP" &&
      (node.properties.name.startsWith("POP ") ||
        node.properties.name.includes("OVERLAY"));
    const childBtnActive = Boolean(
      node.children?.some(
        (c) =>
          c.type === "BUTTON" &&
          (Boolean(activePressIds[c.id]) || (state.values[c.id] ?? 0) > 0.5),
      ),
    );
    const groupChildren = node.children?.map((child) => (
      <RenderToscNode
        key={child.id}
        node={child}
        state={state}
        visibilityOverrides={visibilityOverrides}
        activePressIds={activePressIds}
        flashingIds={flashingIds}
        parentButtonActive={childBtnActive}
        showBounds={showBounds}
        locked={locked}
        txIndicator={txIndicator}
        onButtonPress={onButtonPress}
        onButtonRelease={onButtonRelease}
        onFaderChange={onFaderChange}
        onEncoderDelta={onEncoderDelta}
      />
    ));

    if (isPopupGroup) {
      return (
        <motion.div
          role="region"
          aria-label={node.properties.name}
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985 }}
          transition={{ duration: 0.14 }}
          style={{
            ...baseStyle,
            backgroundColor: node.properties.background
              ? toRgbaCss(color, 1)
              : "transparent",
            border: borderCss,
            pointerEvents: node.properties.interactive ? "auto" : "none",
          }}
        >
          {groupChildren}
        </motion.div>
      );
    }

    return (
      <div
        style={{
          ...baseStyle,
          backgroundColor: node.properties.background
            ? toRgbaCss(color, node.type === "GRID" ? 0.14 : 1)
            : "transparent",
          border: borderCss,
          pointerEvents: node.properties.interactive ? "auto" : "none",
        }}
      >
        <AnimatePresence>{groupChildren}</AnimatePresence>
      </div>
    );
  }

  if (node.type === "LABEL" || node.type === "TEXT") {
    const text = state.textOverrides[node.id] ?? node.values?.text ?? "";
    const textColor = node.properties.textColor ?? color;
    const alignH =
      node.properties.textAlignH === 1
        ? "left"
        : node.properties.textAlignH === 3
          ? "right"
          : "center";
    const justify =
      node.properties.textAlignH === 1
        ? "flex-start"
        : node.properties.textAlignH === 3
          ? "flex-end"
          : "center";
    const alignItems =
      node.properties.textAlignV === 1
        ? "flex-start"
        : node.properties.textAlignV === 3
          ? "flex-end"
          : "center";

    return (
      <div
        style={{
          ...baseStyle,
          backgroundColor: node.properties.background
            ? toRgbaCss(color)
            : "transparent",
          border: borderCss,
          color: parentButtonActive ? "#ffffff" : toRgbaCss(textColor),
          filter: parentButtonActive ? "drop-shadow(0 0 8px rgba(255,255,255,0.65))" : "none",
          fontSize: `${node.properties.textSize ?? 24}px`,
          fontWeight: 700,
          lineHeight: 1.2,
          textAlign: alignH,
          display: "flex",
          alignItems,
          justifyContent: justify,
          padding: "4px 8px",
          whiteSpace: "pre-wrap",
          pointerEvents: "none",
          letterSpacing: "0.02em",
          transition: "color 75ms ease, filter 75ms ease",
        }}
      >
        {text}
      </div>
    );
  }

  if (node.type === "BUTTON") {
    const val = state.values[node.id] ?? 0;
    const isActive = Boolean(activePressIds[node.id]) || val > 0.5;
    const isFlashing = Boolean(flashingIds[node.id]);
    const isToggle = isToggleButton(node.properties.buttonType);
    const feedbackStyles = computeButtonFeedbackStyles(color, {
      hasBackground: Boolean(node.properties.background),
      hasOutline: Boolean(node.properties.outline),
      outlineStyle,
      isActive,
      isFlashing,
    });

    return (
      <button
        type="button"
        aria-label={`${node.properties.name} (${isToggle ? "toggle" : "momentary"})`}
        aria-pressed={isActive}
        aria-disabled={locked}
        disabled={locked}
        onPointerDown={(e) => {
          if (!shouldAcceptPointerDown(e.pointerType, e.button, locked)) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          onButtonPress(node);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          onButtonRelease(node);
        }}
        onPointerCancel={() => onButtonRelease(node)}
        onKeyDown={(e) => {
          if (e.repeat) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onButtonPress(node);
          }
        }}
        onKeyUp={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onButtonRelease(node);
          }
        }}
        className="touch-none transition-[background-color,box-shadow,transform] duration-75 focus-visible:outline-2 focus-visible:outline-amber-400"
        style={{
          ...baseStyle,
          ...feedbackStyles,
          pointerEvents: "auto",
          cursor: locked ? "not-allowed" : "pointer",
        }}
      >
        {isToggle && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "10px",
              right: "10px",
              width: "12px",
              height: "12px",
              borderRadius: "9999px",
              backgroundColor: isActive ? "#ffffff" : toRgbaCss(color, 0.35),
              boxShadow: isActive ? "0 0 10px rgba(255,255,255,0.9)" : "none",
            }}
          />
        )}
        {txIndicator?.nodeId === node.id && (
          <ControlTxBadge status={txIndicator.status} />
        )}
        {showBounds && (
          <BoundsTag x={frame.x} y={frame.y} w={frame.w} h={frame.h} />
        )}
      </button>
    );
  }

  if (node.type === "FADER") {
    return (
      <TouchOscFader
        node={node}
        value={state.values[node.id] ?? 0}
        baseStyle={baseStyle}
        showBounds={showBounds}
        locked={locked}
        txStatus={txIndicator?.nodeId === node.id ? txIndicator.status : null}
        onChange={(val, flush) => onFaderChange(node, val, flush)}
      />
    );
  }

  if (node.type === "ENCODER") {
    return (
      <TouchOscEncoder
        node={node}
        value={state.values[node.id] ?? 0}
        baseStyle={baseStyle}
        showBounds={showBounds}
        locked={locked}
        txStatus={txIndicator?.nodeId === node.id ? txIndicator.status : null}
        onDelta={(delta, flush) => onEncoderDelta(node, delta, flush)}
      />
    );
  }

  return null;
}

function ControlTxBadge({
  status,
}: {
  status: ControlTxIndicator["status"];
}) {
  const color =
    status === "EXECUTED"
      ? "#34d399"
      : status === "SENDING"
        ? "#fbbf24"
        : status === "BLOCKED" || status === "ERROR"
          ? "#f87171"
          : "#a3a3a3";
  const label =
    status === "EXECUTED"
      ? "TX"
      : status === "SENDING"
        ? "…"
        : status === "BLOCKED" || status === "ERROR"
          ? "!"
          : "UI";

  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.12 }}
      aria-hidden="true"
      className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[13px] font-bold leading-none"
      style={{ color, border: `1px solid ${color}` }}
    >
      <span
        className="inline-block size-2 rounded-full"
        style={{ backgroundColor: color }}
      />
      {label}
    </motion.span>
  );
}

function BoundsTag({
  x,
  y,
  w,
  h,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  return (
    <span
      className="pointer-events-none absolute top-1 left-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[15px] leading-none text-cyan-300"
      aria-hidden="true"
    >
      {x},{y} · {w}×{h}
    </span>
  );
}

function TouchOscFader({
  node,
  value,
  baseStyle,
  showBounds,
  locked,
  txStatus,
  onChange,
}: {
  node: ToscNode;
  value: number;
  baseStyle: React.CSSProperties;
  showBounds: boolean;
  locked: boolean;
  txStatus: ControlTxIndicator["status"] | null;
  onChange: (val: number, flush?: boolean) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startVal: number;
    lastVal: number;
    trackLength: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startVal: 0,
    lastVal: 0,
    trackLength: 100,
  });
  const rafRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{
    clientX: number;
    clientY: number;
    shiftKey: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const isHorizontal = node.properties.orientation === 1;
  const isRelative = node.properties.response === 0;
  const isCentered = Boolean(node.properties.centered);
  const { color, frame } = node.properties;

  const computeNextFromPointer = (
    clientX: number,
    clientY: number,
    shiftKey: boolean,
  ) => {
    const el = trackRef.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    if (isRelative || shiftKey) {
      return computeRelativeFaderValue({
        startValue: dragStateRef.current.startVal,
        deltaX: clientX - dragStateRef.current.startX,
        deltaY: clientY - dragStateRef.current.startY,
        trackLength: dragStateRef.current.trackLength,
        isHorizontal,
        fine: shiftKey,
      });
    }
    return computeAbsoluteFaderValue({
      clientX,
      clientY,
      rectLeft: rect.left,
      rectTop: rect.top,
      rectWidth: rect.width,
      rectHeight: rect.height,
      isHorizontal,
    });
  };

  const pct = Math.round(value * 100);
  const centeredFill = computeCenteredFillBounds(value, isHorizontal);

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={node.properties.name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct}%`}
      aria-disabled={locked}
      onPointerDown={(e) => {
        if (!shouldAcceptPointerDown(e.pointerType, e.button, locked)) return;
        e.preventDefault();
        const el = trackRef.current;
        const rect = el?.getBoundingClientRect();
        const trackLen = rect
          ? Math.max(1, isHorizontal ? rect.width : rect.height)
          : 100;
        dragStateRef.current = {
          active: true,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startVal: value,
          lastVal: value,
          trackLength: trackLen,
        };
        setIsDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        if (!isRelative && !e.shiftKey) {
          const next = computeNextFromPointer(e.clientX, e.clientY, false);
          dragStateRef.current.lastVal = next;
          onChange(next, false);
        }
      }}
      onPointerMove={(e) => {
        if (
          !dragStateRef.current.active ||
          !isMatchingPointer(dragStateRef.current.pointerId, e.pointerId) ||
          locked
        ) {
          return;
        }
        pendingPointerRef.current = {
          clientX: e.clientX,
          clientY: e.clientY,
          shiftKey: e.shiftKey,
        };
        if (rafRef.current === null) {
          rafRef.current = requestAnimationFrame(() => {
            rafRef.current = null;
            const pt = pendingPointerRef.current;
            if (!pt || !dragStateRef.current.active) return;
            const next = computeNextFromPointer(
              pt.clientX,
              pt.clientY,
              pt.shiftKey,
            );
            dragStateRef.current.lastVal = next;
            onChange(next, false);
          });
        }
      }}
      onPointerUp={(e) => {
        if (
          !dragStateRef.current.active ||
          !isMatchingPointer(dragStateRef.current.pointerId, e.pointerId)
        ) {
          return;
        }
        dragStateRef.current.active = false;
        dragStateRef.current.pointerId = null;
        setIsDragging(false);
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        const finalVal = computeNextFromPointer(
          e.clientX,
          e.clientY,
          e.shiftKey,
        );
        onChange(finalVal, true);
      }}
      onPointerCancel={(e) => {
        if (!isMatchingPointer(dragStateRef.current.pointerId, e.pointerId)) {
          return;
        }
        dragStateRef.current.active = false;
        dragStateRef.current.pointerId = null;
        setIsDragging(false);
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      }}
      onWheel={(e) => {
        if (locked) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.04;
        onChange(value + (e.deltaY < 0 ? step : -step), true);
      }}
      onKeyDown={(e) => {
        if (locked) return;
        const step = e.shiftKey ? 0.01 : 0.05;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault();
          onChange(value + step, true);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault();
          onChange(value - step, true);
        } else if (e.key === "PageUp") {
          e.preventDefault();
          onChange(value + 0.1, true);
        } else if (e.key === "PageDown") {
          e.preventDefault();
          onChange(value - 0.1, true);
        } else if (e.key === "Home") {
          e.preventDefault();
          onChange(0, true);
        } else if (e.key === "End") {
          e.preventDefault();
          onChange(1, true);
        }
      }}
      className="touch-none focus-visible:outline-2 focus-visible:outline-amber-400"
      style={{
        ...baseStyle,
        backgroundColor: "rgba(255,255,255,0.04)",
        border: `2px solid ${toRgbaCss(color, isDragging ? 1 : 0.55)}`,
        boxShadow: isDragging ? `0 0 22px ${toRgbaCss(color, 0.38)}` : "none",
        overflow: "hidden",
        pointerEvents: "auto",
        cursor: locked ? "not-allowed" : isHorizontal ? "ew-resize" : "ns-resize",
      }}
    >
      {node.properties.bar !== false && (
        <div
          style={{
            position: "absolute",
            left: isHorizontal
              ? `${isCentered ? centeredFill.offsetPct : 0}%`
              : 0,
            bottom: isHorizontal
              ? 0
              : `${isCentered ? centeredFill.offsetPct : 0}%`,
            width: isHorizontal
              ? `${isCentered ? centeredFill.sizePct : pct}%`
              : "100%",
            height: isHorizontal
              ? "100%"
              : `${isCentered ? centeredFill.sizePct : pct}%`,
            backgroundColor: toRgbaCss(color, isDragging ? 0.45 : 0.34),
            pointerEvents: "none",
          }}
        />
      )}

      <div
        style={{
          position: "absolute",
          left: isHorizontal ? "4%" : "50%",
          top: isHorizontal ? "50%" : "4%",
          width: isHorizontal ? "92%" : "4px",
          height: isHorizontal ? "4px" : "92%",
          transform: isHorizontal ? "translateY(-50%)" : "translateX(-50%)",
          backgroundColor: "rgba(255,255,255,0.16)",
          pointerEvents: "none",
        }}
      />

      {node.properties.cursor !== false && (
        <div
          style={{
            position: "absolute",
            left: isHorizontal ? `calc(${pct}% - 18px)` : "6%",
            bottom: isHorizontal ? "6%" : `calc(${pct}% - 18px)`,
            width: isHorizontal ? "36px" : "88%",
            height: isHorizontal ? "88%" : "36px",
            borderRadius: "6px",
            backgroundColor: toRgbaCss(color, 0.95),
            border: isDragging
              ? "2px solid #ffffff"
              : "2px solid rgba(255,255,255,0.75)",
            boxShadow: `0 0 ${isDragging ? 24 : 16}px ${toRgbaCss(color, isDragging ? 0.8 : 0.5)}`,
            pointerEvents: "none",
          }}
        />
      )}

      {isDragging && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded bg-black/85 px-2 py-0.5 font-mono text-[18px] font-bold text-white shadow"
        >
          {pct}%
        </span>
      )}

      {txStatus && <ControlTxBadge status={txStatus} />}
      {showBounds && (
        <BoundsTag x={frame.x} y={frame.y} w={frame.w} h={frame.h} />
      )}
    </div>
  );
}

function TouchOscEncoder({
  node,
  value,
  baseStyle,
  showBounds,
  locked,
  txStatus,
  onDelta,
}: {
  node: ToscNode;
  value: number;
  baseStyle: React.CSSProperties;
  showBounds: boolean;
  locked: boolean;
  txStatus: ControlTxIndicator["status"] | null;
  onDelta: (delta: number, flush?: boolean) => void;
}) {
  const dialRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastAngle: number;
    lastY: number;
    useCircular: boolean;
    lastStepDelta: number;
  }>({
    active: false,
    pointerId: null,
    lastAngle: 0,
    lastY: 0,
    useCircular: true,
    lastStepDelta: 0,
  });
  const [isDragging, setIsDragging] = useState(false);
  const { color, frame } = node.properties;
  const pct = Math.round(value * 100);
  const angleDeg = value * 300 - 150;

  return (
    <div
      ref={dialRef}
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={node.properties.name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct}%`}
      aria-disabled={locked}
      onPointerDown={(e) => {
        if (!shouldAcceptPointerDown(e.pointerType, e.button, locked)) return;
        e.preventDefault();
        const rect = dialRef.current?.getBoundingClientRect();
        const cx = rect ? rect.left + rect.width / 2 : e.clientX;
        const cy = rect ? rect.top + rect.height / 2 : e.clientY;
        const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
        dragRef.current = {
          active: true,
          pointerId: e.pointerId,
          lastAngle: pointerAngleFromCenter(e.clientX, e.clientY, cx, cy),
          lastY: e.clientY,
          useCircular: dist > 14,
          lastStepDelta: 0,
        };
        setIsDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (
          !dragRef.current.active ||
          !isMatchingPointer(dragRef.current.pointerId, e.pointerId) ||
          locked
        ) {
          return;
        }
        if (dragRef.current.useCircular && dialRef.current) {
          const rect = dialRef.current.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const nextAngle = pointerAngleFromCenter(e.clientX, e.clientY, cx, cy);
          const delta = computeEncoderAngleDelta({
            prevAngleRad: dragRef.current.lastAngle,
            nextAngleRad: nextAngle,
            fine: e.shiftKey,
          });
          dragRef.current.lastAngle = nextAngle;
          if (Math.abs(delta) > 0.0005) {
            dragRef.current.lastStepDelta = delta;
            onDelta(delta, false);
          }
          return;
        }
        const dy = dragRef.current.lastY - e.clientY;
        if (Math.abs(dy) >= 2) {
          dragRef.current.lastY = e.clientY;
          const delta = dy * (e.shiftKey ? 0.001 : 0.004);
          dragRef.current.lastStepDelta = delta;
          onDelta(delta, false);
        }
      }}
      onPointerUp={(e) => {
        if (
          !dragRef.current.active ||
          !isMatchingPointer(dragRef.current.pointerId, e.pointerId)
        ) {
          return;
        }
        dragRef.current.active = false;
        dragRef.current.pointerId = null;
        setIsDragging(false);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        if (Math.abs(dragRef.current.lastStepDelta) > 0.0005) {
          onDelta(dragRef.current.lastStepDelta, true);
        }
      }}
      onPointerCancel={(e) => {
        if (!isMatchingPointer(dragRef.current.pointerId, e.pointerId)) return;
        dragRef.current.active = false;
        dragRef.current.pointerId = null;
        setIsDragging(false);
      }}
      onWheel={(e) => {
        if (locked) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.008 : 0.03;
        onDelta(e.deltaY < 0 ? step : -step, true);
      }}
      onKeyDown={(e) => {
        if (locked) return;
        const step = e.shiftKey ? 0.01 : 0.05;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault();
          onDelta(step, true);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault();
          onDelta(-step, true);
        } else if (e.key === "PageUp") {
          e.preventDefault();
          onDelta(0.1, true);
        } else if (e.key === "PageDown") {
          e.preventDefault();
          onDelta(-0.1, true);
        }
      }}
      className="touch-none focus-visible:outline-2 focus-visible:outline-amber-400"
      style={{
        ...baseStyle,
        backgroundColor: "rgba(25, 27, 32, 0.92)",
        border: `6px solid ${toRgbaCss(color, isDragging ? 1 : 0.85)}`,
        boxShadow: isDragging
          ? `inset 0 0 56px ${toRgbaCss(color, 0.34)}, 0 0 40px ${toRgbaCss(color, 0.35)}`
          : `inset 0 0 40px ${toRgbaCss(color, 0.18)}, 0 0 30px ${toRgbaCss(color, 0.16)}`,
        pointerEvents: "auto",
        cursor: locked ? "not-allowed" : isDragging ? "grabbing" : "grab",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: "16px",
          borderRadius: "9999px",
          border: "2px dashed rgba(255,255,255,0.16)",
          transform: `rotate(${angleDeg}deg)`,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: "12px",
            left: "50%",
            width: "14px",
            height: "48px",
            transform: "translateX(-50%)",
            borderRadius: "7px",
            backgroundColor: toRgbaCss(color, 1),
            boxShadow: `0 0 14px ${toRgbaCss(color, 0.8)}`,
          }}
        />
      </div>

      {txStatus && <ControlTxBadge status={txStatus} />}
      {showBounds && (
        <BoundsTag x={frame.x} y={frame.y} w={frame.w} h={frame.h} />
      )}
    </div>
  );
}
