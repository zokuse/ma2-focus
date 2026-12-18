"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ToscColor,
  ToscLocalBinding,
  ToscNode,
} from "@/types/virtual-console";

export interface ControlInteractionEvent {
  nodeId: string;
  controlName: string;
  controlType: ToscNode["type"];
  action: "press" | "release" | "toggle-on" | "toggle-off" | "fader" | "encoder";
  value: number;
  telnetCommand?: string;
}

interface TouchOscSurfaceProps {
  root: ToscNode;
  canvasWidth: number;
  canvasHeight: number;
  locked?: boolean;
  onControlInteract?: (event: ControlInteractionEvent) => void;
}

interface NodeStateMap {
  values: Record<string, number>;
  visibility: Record<string, boolean>;
  textOverrides: Record<string, string>;
}

function toRgba(c: ToscColor, alphaMultiplier = 1): string {
  const r = Math.round(Math.max(0, Math.min(1, c.r)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, c.g)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, c.b)) * 255);
  const a = Math.max(0, Math.min(1, c.a * alphaMultiplier));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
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
  locked = false,
  onControlInteract,
}: TouchOscSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.4);
  const [state, setState] = useState<NodeStateMap>(() =>
    buildInitialState(root),
  );
  const [activePressIds, setActivePressIds] = useState<Record<string, boolean>>(
    {},
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      setScale(rect.width / canvasWidth);
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [canvasWidth]);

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
          // Blackout toggle: x=1 sets Grand Master to 0, x=0 restores 1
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

  const handleFaderChange = (node: ToscNode, nextVal: number) => {
    const clamped = Math.max(0, Math.min(1, nextVal));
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

    onControlInteract?.({
      nodeId: node.id,
      controlName: node.properties.name,
      controlType: node.type,
      action: "fader",
      value: pct,
      telnetCommand: formatTelnetTemplate(node.telnetPreview?.change, {
        value: pct,
      }),
    });
  };

  const handleEncoderDelta = (node: ToscNode, deltaNorm: number) => {
    const current = state.values[node.id] ?? 0;
    const nextVal = Math.max(0, Math.min(1, current + deltaNorm));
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

    onControlInteract?.({
      nodeId: node.id,
      controlName: node.properties.name,
      controlType: node.type,
      action: "encoder",
      value: pct,
      telnetCommand: formatTelnetTemplate(node.telnetPreview?.change, {
        delta: stepDelta,
      }),
    });
  };

  const scaledHeight = useMemo(
    () => Math.max(200, Math.round(canvasHeight * scale)),
    [canvasHeight, scale],
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden rounded-xl border border-neutral-800 bg-[#0b0d10] shadow-2xl select-none"
      style={{ height: `${scaledHeight}px` }}
      aria-label="TouchOSC virtual console surface"
    >
      <div
        className="origin-top-left"
        style={{
          width: `${canvasWidth}px`,
          height: `${canvasHeight}px`,
          transform: `scale(${scale})`,
        }}
      >
        <RenderToscNode
          node={root}
          state={state}
          activePressIds={activePressIds}
          locked={locked}
          onButtonPress={(node) => {
            if (locked) return;
            const isToggle =
              node.properties.buttonType === 1 ||
              node.properties.buttonType === 2;
            if (isToggle) {
              const cur = state.values[node.id] ?? 0;
              const nextVal = cur > 0.5 ? 0 : 1;
              setState((prev) => ({
                ...prev,
                values: { ...prev.values, [node.id]: nextVal },
              }));
              applyLocalBindings(node.localBindings, nextVal);
              onControlInteract?.({
                nodeId: node.id,
                controlName: node.properties.name,
                controlType: node.type,
                action: nextVal > 0.5 ? "toggle-on" : "toggle-off",
                value: nextVal,
                telnetCommand:
                  nextVal > 0.5
                    ? node.telnetPreview?.press
                    : (node.telnetPreview?.release ?? node.telnetPreview?.press),
              });
            } else {
              setActivePressIds((p) => ({ ...p, [node.id]: true }));
              setState((prev) => ({
                ...prev,
                values: { ...prev.values, [node.id]: 1 },
              }));
              onControlInteract?.({
                nodeId: node.id,
                controlName: node.properties.name,
                controlType: node.type,
                action: "press",
                value: 1,
                telnetCommand: node.telnetPreview?.press,
              });
            }
          }}
          onButtonRelease={(node) => {
            const isToggle =
              node.properties.buttonType === 1 ||
              node.properties.buttonType === 2;
            if (isToggle) return;
            if (!activePressIds[node.id]) return;
            setActivePressIds((p) => ({ ...p, [node.id]: false }));
            setState((prev) => ({
              ...prev,
              values: { ...prev.values, [node.id]: 0 },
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
          onFaderChange={(node, val) => {
            if (!locked) handleFaderChange(node, val);
          }}
          onEncoderDelta={(node, delta) => {
            if (!locked) handleEncoderDelta(node, delta);
          }}
        />
      </div>
    </div>
  );
}

interface RenderToscNodeProps {
  node: ToscNode;
  state: NodeStateMap;
  activePressIds: Record<string, boolean>;
  locked: boolean;
  onButtonPress: (node: ToscNode) => void;
  onButtonRelease: (node: ToscNode) => void;
  onFaderChange: (node: ToscNode, val: number) => void;
  onEncoderDelta: (node: ToscNode, delta: number) => void;
}

function RenderToscNode({
  node,
  state,
  activePressIds,
  locked,
  onButtonPress,
  onButtonRelease,
  onFaderChange,
  onEncoderDelta,
}: RenderToscNodeProps) {
  const isVisible = state.visibility[node.id] ?? true;
  if (!isVisible) return null;

  const { frame, color, cornerRadius = 0, shape = 1 } = node.properties;
  const radiusCss = shape === 2 ? "9999px" : `${cornerRadius}px`;
  const borderCss = node.properties.outline
    ? `2px solid ${toRgba(color, 0.85)}`
    : "none";

  const baseStyle: React.CSSProperties = {
    position: "absolute",
    left: `${frame.x}px`,
    top: `${frame.y}px`,
    width: `${frame.w}px`,
    height: `${frame.h}px`,
    borderRadius: radiusCss,
  };

  if (node.type === "GROUP" || node.type === "GRID" || node.type === "BOX") {
    return (
      <div
        style={{
          ...baseStyle,
          backgroundColor: node.properties.background
            ? toRgba(color, node.type === "GRID" ? 0.14 : 1)
            : "transparent",
          border: borderCss,
          pointerEvents: node.properties.interactive ? "auto" : "none",
        }}
      >
        {node.children?.map((child) => (
          <RenderToscNode
            key={child.id}
            node={child}
            state={state}
            activePressIds={activePressIds}
            locked={locked}
            onButtonPress={onButtonPress}
            onButtonRelease={onButtonRelease}
            onFaderChange={onFaderChange}
            onEncoderDelta={onEncoderDelta}
          />
        ))}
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
            ? toRgba(color)
            : "transparent",
          border: borderCss,
          color: toRgba(textColor),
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
        }}
      >
        {text}
      </div>
    );
  }

  if (node.type === "BUTTON") {
    const val = state.values[node.id] ?? 0;
    const isActive = Boolean(activePressIds[node.id]) || val > 0.5;
    const bgAlpha = isActive ? 0.92 : node.properties.background ? 0.28 : 0;

    return (
      <button
        type="button"
        aria-label={node.properties.name}
        aria-pressed={isActive}
        disabled={locked}
        onPointerDown={(e) => {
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
        className="touch-none transition-[filter,transform] duration-75 focus-visible:outline-2 focus-visible:outline-amber-400"
        style={{
          ...baseStyle,
          backgroundColor: toRgba(color, bgAlpha),
          border: node.properties.outline
            ? `3px solid ${toRgba(color, isActive ? 1 : 0.78)}`
            : "none",
          boxShadow: isActive
            ? `0 0 24px ${toRgba(color, 0.55)}, inset 0 0 14px ${toRgba(color, 0.4)}`
            : "inset 0 1px 0 rgba(255,255,255,0.06)",
          transform: isActive ? "scale(0.985)" : "scale(1)",
          pointerEvents: "auto",
          cursor: locked ? "not-allowed" : "pointer",
        }}
      />
    );
  }

  if (node.type === "FADER") {
    return (
      <TouchOscFader
        node={node}
        value={state.values[node.id] ?? 0}
        baseStyle={baseStyle}
        locked={locked}
        onChange={(val) => onFaderChange(node, val)}
      />
    );
  }

  if (node.type === "ENCODER") {
    return (
      <TouchOscEncoder
        node={node}
        value={state.values[node.id] ?? 0}
        baseStyle={baseStyle}
        locked={locked}
        onDelta={(delta) => onEncoderDelta(node, delta)}
      />
    );
  }

  return null;
}

function TouchOscFader({
  node,
  value,
  baseStyle,
  locked,
  onChange,
}: {
  node: ToscNode;
  value: number;
  baseStyle: React.CSSProperties;
  locked: boolean;
  onChange: (val: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const isHorizontal = node.properties.orientation === 1;
  const { color } = node.properties;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (isHorizontal) {
      const ratio = (clientX - rect.left) / Math.max(1, rect.width);
      onChange(Math.max(0, Math.min(1, ratio)));
    } else {
      const ratio = 1 - (clientY - rect.top) / Math.max(1, rect.height);
      onChange(Math.max(0, Math.min(1, ratio)));
    }
  };

  const pct = Math.round(value * 100);

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={node.properties.name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      onPointerDown={(e) => {
        if (locked) return;
        e.preventDefault();
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current || locked) return;
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      onWheel={(e) => {
        if (locked) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.04;
        onChange(value + (e.deltaY < 0 ? step : -step));
      }}
      onKeyDown={(e) => {
        if (locked) return;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault();
          onChange(value + 0.05);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault();
          onChange(value - 0.05);
        }
      }}
      className="touch-none focus-visible:outline-2 focus-visible:outline-amber-400"
      style={{
        ...baseStyle,
        backgroundColor: "rgba(255,255,255,0.04)",
        border: `2px solid ${toRgba(color, 0.55)}`,
        overflow: "hidden",
        pointerEvents: "auto",
        cursor: locked ? "not-allowed" : "ns-resize",
      }}
    >
      {/* Fader bar fill */}
      {node.properties.bar !== false && (
        <div
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: isHorizontal ? `${pct}%` : "100%",
            height: isHorizontal ? "100%" : `${pct}%`,
            backgroundColor: toRgba(color, 0.34),
            pointerEvents: "none",
          }}
        />
      )}

      {/* Center track groove */}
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

      {/* Fader cap / cursor */}
      {node.properties.cursor !== false && (
        <div
          style={{
            position: "absolute",
            left: isHorizontal ? `calc(${pct}% - 18px)` : "6%",
            bottom: isHorizontal ? "6%" : `calc(${pct}% - 18px)`,
            width: isHorizontal ? "36px" : "88%",
            height: isHorizontal ? "88%" : "36px",
            borderRadius: "6px",
            backgroundColor: toRgba(color, 0.95),
            border: "2px solid rgba(255,255,255,0.75)",
            boxShadow: `0 0 18px ${toRgba(color, 0.5)}`,
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}

function TouchOscEncoder({
  node,
  value,
  baseStyle,
  locked,
  onDelta,
}: {
  node: ToscNode;
  value: number;
  baseStyle: React.CSSProperties;
  locked: boolean;
  onDelta: (delta: number) => void;
}) {
  const draggingRef = useRef(false);
  const lastYRef = useRef(0);
  const { color } = node.properties;
  const angleDeg = value * 300 - 150;

  return (
    <div
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={node.properties.name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      onPointerDown={(e) => {
        if (locked) return;
        e.preventDefault();
        draggingRef.current = true;
        lastYRef.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current || locked) return;
        const dy = lastYRef.current - e.clientY;
        if (Math.abs(dy) >= 2) {
          lastYRef.current = e.clientY;
          onDelta(dy * 0.004);
        }
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      onWheel={(e) => {
        if (locked) return;
        e.preventDefault();
        onDelta(e.deltaY < 0 ? 0.03 : -0.03);
      }}
      onKeyDown={(e) => {
        if (locked) return;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault();
          onDelta(0.05);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault();
          onDelta(-0.05);
        }
      }}
      className="touch-none focus-visible:outline-2 focus-visible:outline-amber-400"
      style={{
        ...baseStyle,
        backgroundColor: "rgba(25, 27, 32, 0.9)",
        border: `6px solid ${toRgba(color, 0.85)}`,
        boxShadow: `inset 0 0 40px ${toRgba(color, 0.18)}, 0 0 30px ${toRgba(color, 0.16)}`,
        pointerEvents: "auto",
        cursor: locked ? "not-allowed" : "grab",
      }}
    >
      {/* Rotating indicator arm */}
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
            backgroundColor: toRgba(color, 1),
            boxShadow: `0 0 14px ${toRgba(color, 0.8)}`,
          }}
        />
      </div>
    </div>
  );
}
