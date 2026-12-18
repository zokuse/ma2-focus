export type ToscNodeType =
  | "GROUP"
  | "BOX"
  | "LABEL"
  | "TEXT"
  | "BUTTON"
  | "FADER"
  | "ENCODER"
  | "GRID";

export interface ToscColor {
  r: number; // 0..1
  g: number; // 0..1
  b: number; // 0..1
  a: number; // 0..1
}

export interface ToscFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ToscLocalBinding {
  triggerVar: "x" | "touch";
  triggerCondition: "ANY" | "RISE" | "FALL";
  dstType: "PROPERTY" | "VALUE";
  dstVar: "visible" | "x" | "text" | "tag";
  dstId: string;
}

export interface ToscNodeProperties {
  name: string;
  frame: ToscFrame;
  color: ToscColor;
  textColor?: ToscColor;
  background?: boolean;
  outline?: boolean;
  outlineStyle?: 0 | 1;
  cornerRadius?: number;
  shape?: 1 | 2; // 1 = rect, 2 = circle
  orientation?: 0 | 1 | 2; // 0 = vertical/default, 1 = horizontal, 2 = rotated
  visible?: boolean;
  interactive?: boolean;
  buttonType?: 0 | 1 | 2; // 0 = momentary, 1 = latch, 2 = toggle
  bar?: boolean;
  cursor?: boolean;
  centered?: boolean;
  response?: 0 | 1; // 0 = relative, 1 = absolute
  textAlignH?: 0 | 1 | 2 | 3;
  textAlignV?: 0 | 1 | 2 | 3;
  textSize?: number;
  tag?: string;
}

export interface ToscNode {
  id: string;
  type: ToscNodeType;
  properties: ToscNodeProperties;
  values?: {
    x?: number;
    y?: number;
    text?: string;
    touch?: boolean;
  };
  localBindings?: ToscLocalBinding[];
  /** Hint command template for stub preview (Telnet, not OSC) */
  telnetPreview?: {
    press?: string;
    release?: string;
    change?: string;
  };
  children?: ToscNode[];
}

export interface ConsoleLayoutPreset {
  id: string;
  name: string;
  sourceFilename: string;
  canvasWidth: number;
  canvasHeight: number;
  root: ToscNode;
}
