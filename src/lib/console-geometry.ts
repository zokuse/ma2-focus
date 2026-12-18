import type {
  ToscColor,
  ToscFrame,
  ToscNode,
  ToscNodeType,
} from "@/types/virtual-console";

export type SurfaceFitMode = "fit" | "width";

export interface SurfaceLayoutMetrics {
  scale: number;
  scaledWidth: number;
  scaledHeight: number;
}

export interface FlattenedLayoutControl {
  controlKey: string;
  controlType: ToscNodeType;
  name: string;
  label: string;
  pageName: string;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  interactive: boolean;
}

/**
 * Computes proportional TouchOSC canvas scaling for either full-viewport fit
 * ("fit") or full container width ("width").
 */
export function computeSurfaceScale(
  viewportWidth: number,
  viewportHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  fitMode: SurfaceFitMode = "fit",
): SurfaceLayoutMetrics {
  const safeCanvasW = Math.max(1, canvasWidth);
  const safeCanvasH = Math.max(1, canvasHeight);
  const safeViewW = Math.max(1, viewportWidth);
  const safeViewH = Math.max(1, viewportHeight);

  const widthScale = safeViewW / safeCanvasW;
  const heightScale = safeViewH / safeCanvasH;

  const scale =
    fitMode === "fit" ? Math.min(widthScale, heightScale) : widthScale;

  return {
    scale,
    scaledWidth: Math.max(1, Math.round(safeCanvasW * scale)),
    scaledHeight: Math.max(1, Math.round(safeCanvasH * scale)),
  };
}

/**
 * Converts parent-relative TouchOSC node frames into absolute canvas coordinates
 * matching the PRD `layout_controls` geometry model.
 */
export function flattenLayoutControls(
  node: ToscNode,
  parentX = 0,
  parentY = 0,
  pageName = "CMD",
  acc: FlattenedLayoutControl[] = [],
): FlattenedLayoutControl[] {
  const absX = parentX + node.properties.frame.x;
  const absY = parentY + node.properties.frame.y;
  const nextPage =
    node.type === "GROUP" && node.properties.name !== "group"
      ? node.properties.name
      : pageName;

  if (
    node.type === "BUTTON" ||
    node.type === "FADER" ||
    node.type === "ENCODER" ||
    node.type === "LABEL" ||
    node.type === "TEXT"
  ) {
    acc.push({
      controlKey: node.id,
      controlType: node.type,
      name: node.properties.name,
      label: node.values?.text ?? node.properties.name,
      pageName: nextPage,
      positionX: Math.round(absX),
      positionY: Math.round(absY),
      width: Math.round(node.properties.frame.w),
      height: Math.round(node.properties.frame.h),
      interactive: node.properties.interactive !== false,
    });
  }

  for (const child of node.children ?? []) {
    flattenLayoutControls(child, absX, absY, nextPage, acc);
  }

  return acc;
}

export function toRgbaCss(c: ToscColor, alphaMultiplier = 1): string {
  const r = Math.round(Math.max(0, Math.min(1, c.r)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, c.g)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, c.b)) * 255);
  const a = Math.max(0, Math.min(1, c.a * alphaMultiplier));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function computeControlBoxStyle(
  frame: ToscFrame,
  cornerRadius = 0,
  shape: 1 | 2 = 1,
): React.CSSProperties {
  return {
    position: "absolute",
    left: `${frame.x}px`,
    top: `${frame.y}px`,
    width: `${frame.w}px`,
    height: `${frame.h}px`,
    borderRadius: shape === 2 ? "9999px" : `${cornerRadius}px`,
  };
}
