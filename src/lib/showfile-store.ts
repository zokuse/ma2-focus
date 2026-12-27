export type Ma2PresetTab =
  | "DIMMER"
  | "POSITION"
  | "GOBO"
  | "COLOR"
  | "BEAM"
  | "FOCUS"
  | "CONTROL";

export interface FixtureChannelSet {
  name: string;
  from: number; // 0..100 console encoder value
  to: number; // 0..100 console encoder value
  fromDmx: number; // 0..255 coarse DMX
  toDmx: number; // 0..255 coarse DMX
}

export interface FixtureAttributeDef {
  /** Exact grandMA2 CLI attribute name, e.g. "COLORRGB1", "EFFECTINDEXROTATE" */
  attr: string;
  /** Short wheel display label, e.g. "R", "Effect<>", "Dim" */
  display: string;
  /** Canonical grandMA2 PresetType tab */
  preset: Ma2PresetTab;
  /** 1-based DMX coarse channel offset */
  coarse: number;
  /** Optional 1-based DMX fine channel offset */
  fine?: number;
  /** Optional encoder range (degrees for Pan/Tilt) */
  from?: number;
  to?: number;
  /** Optional built-in discrete slot/preset values (e.g. C1: open, red, green...) */
  sets?: FixtureChannelSet[];
}

export interface FixtureDmxChannels {
  dim?: number; // 1-based offset from fixture patch start address
  pan?: number; // 1-based coarse offset
  panFine?: number; // 1-based fine offset
  panMinDeg?: number;
  panMaxDeg?: number;
  tilt?: number; // 1-based coarse offset
  tiltFine?: number; // 1-based fine offset
  tiltMinDeg?: number;
  tiltMaxDeg?: number;
  red?: number;
  green?: number;
  blue?: number;
  cyan?: number;
  magenta?: number;
  yellow?: number;
  /** Full dynamic attribute list matching grandMA2 FixtureType */
  attributes?: FixtureAttributeDef[];
}

export interface FixtureLiveDmx {
  dim?: number; // 0..100
  pan?: number; // degrees
  tilt?: number; // degrees
  color?: string; // hex #RRGGBB
  /** Per-attribute live values keyed by exact uppercase grandMA2 attribute name */
  attrs?: Record<string, number>;
}

export interface RigFixture {
  id: number;
  kind?: "fixture" | "channel";
  name: string;
  layer?: string;
  fixtureType?: string;
  x: number; // 0..100 percentage of stage width
  y: number; // 0..100 percentage of stage height
  color?: string;
  dmxUniverse?: number; // 1-based grandMA2 universe
  dmxAddress?: number; // 1-based DMX start address (1..512)
  dmxChannels?: FixtureDmxChannels;
  panOffset?: number; // degrees added to DMX output by grandMA2 Patch PanOffset
  tiltOffset?: number; // degrees added to DMX output by grandMA2 Patch TiltOffset
  panDmxInvert?: boolean;
  tiltDmxInvert?: boolean;
  panTiltSwap?: boolean;
}

export function getFixtureKey(
  fixture: Pick<RigFixture, "id" | "kind">,
): string {
  return `${fixture.kind ?? "fixture"}:${fixture.id}`;
}

export function formatMa2IdRange(ids: number[]): string {
  const unique = Array.from(new Set(ids))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (unique.length === 0) return "";
  const ranges: string[] = [];
  let start = unique[0];
  let prev = unique[0];
  for (let i = 1; i < unique.length; i++) {
    if (unique[i] === prev + 1) {
      prev = unique[i];
    } else {
      ranges.push(start === prev ? `${start}` : `${start} Thru ${prev}`);
      start = unique[i];
      prev = unique[i];
    }
  }
  ranges.push(start === prev ? `${start}` : `${start} Thru ${prev}`);
  return ranges.join(" + ");
}

/**
 * Build a single-line grandMA2 Telnet selection command without semicolons
 * (uses `Fixture ... + Channel ...` combined syntax so both Fixture 1 and Channel 1
 * can coexist cleanly without collisions).
 */
export function buildMa2FixtureSelectionCommand(
  fixtures: Pick<RigFixture, "id" | "kind">[],
  selected: Array<number | string>,
): string {
  if (selected.length === 0) return "Clear Selection";

  const fixtureIds: number[] = [];
  const channelIds: number[] = [];

  const kindById = new Map<number, "fixture" | "channel">();
  for (const f of fixtures) {
    if (!kindById.has(f.id)) {
      kindById.set(f.id, f.kind ?? "fixture");
    }
  }

  for (const item of selected) {
    if (typeof item === "string") {
      const m = item.match(/^(fixture|channel):(\d+)$/);
      if (!m) continue;
      const kind = m[1] as "fixture" | "channel";
      const id = Number(m[2]);
      if (!Number.isFinite(id) || id <= 0) continue;
      if (kind === "channel") {
        channelIds.push(id);
      } else {
        fixtureIds.push(id);
      }
      continue;
    }

    if (!Number.isFinite(item) || item <= 0) continue;
    if (kindById.get(item) === "channel") {
      channelIds.push(item);
    } else {
      fixtureIds.push(item);
    }
  }

  if (fixtureIds.length === 0 && channelIds.length === 0) {
    return "Clear Selection";
  }

  const parts: string[] = [];
  if (fixtureIds.length > 0) {
    parts.push(`Fixture ${formatMa2IdRange(fixtureIds)}`);
  }
  if (channelIds.length > 0) {
    parts.push(`Channel ${formatMa2IdRange(channelIds)}`);
  }
  return parts.join(" + ");
}

export interface LayoutTextElement {
  text: string;
  x: number; // 0..100 percentage of stage width
  y: number; // 0..100 percentage of stage height
}

export interface ShowLayoutDef {
  id: number;
  name: string;
  aspectRatio?: number;
  fixtures: RigFixture[];
  texts?: LayoutTextElement[];
}

export interface ShowPresetItem {
  id: number; // e.g. 1..120 for Preset 2.<id>
  name: string;
  occupied: boolean;
  mode?: "Selective" | "Global" | "Universal";
  fixtureKeys?: string[];
  /** Stored per-fixture attribute values from grandMA2 Preset XML (e.g. `{ "fixture:101": { PAN: -1.35, TILT: 101.16 } }`). */
  values?: Record<string, Record<string, number>>;
}

/**
 * Matches a fixture's live DMX values against stored presets (e.g. Position Preset 2.2 "UP").
 * All attributes stored in the preset for that fixture must match within `tolerance`
 * so the label clears as soon as the fixture moves off the preset (matching grandMA2).
 */
export function findMatchingPresetName(
  presets: ShowPresetItem[] | undefined,
  fixtureKey: string | null,
  liveValues:
    | { pan?: number; tilt?: number; attrs?: Record<string, number> }
    | undefined,
  targetAttr: string,
  tolerance = 0.5,
): string | undefined {
  if (!presets || presets.length === 0 || !fixtureKey || !liveValues) {
    return undefined;
  }
  const upper = targetAttr.toUpperCase();
  for (const preset of presets) {
    if (!preset.occupied || !preset.name || !preset.values) continue;
    const fixVals = preset.values[fixtureKey];
    if (!fixVals || !(upper in fixVals)) continue;
    let allMatch = true;
    let checked = 0;
    for (const [attr, storedVal] of Object.entries(fixVals)) {
      let liveVal: number | undefined;
      if (attr === "PAN") {
        liveVal = liveValues.pan ?? liveValues.attrs?.PAN;
      } else if (attr === "TILT") {
        liveVal = liveValues.tilt ?? liveValues.attrs?.TILT;
      } else {
        liveVal = liveValues.attrs?.[attr];
      }
      if (typeof liveVal !== "number" || !Number.isFinite(liveVal)) {
        allMatch = false;
        break;
      }
      if (Math.abs(liveVal - storedVal) > tolerance) {
        allMatch = false;
        break;
      }
      checked += 1;
    }
    if (allMatch && checked > 0) {
      return preset.name;
    }
  }
  return undefined;
}

export interface ShowGroupItem {
  id: number;
  name: string;
  fixtureKeys?: string[];
}

export type Ma2EncoderResolution = "normal" | "fine" | "ultra";

export interface ShowfileData {
  source: "default" | "telnet" | "xml" | "manual";
  showfileName?: string;
  syncedAt: string | null;
  layouts: ShowLayoutDef[];
  /** Patched fixtures not placed in Layout 1 (e.g. Hazer, Dimmer 00, SFX) so Encoder & DMX still resolve their real attributes. */
  patchFixtures?: RigFixture[];
  groups: ShowGroupItem[];
  positionPresets: ShowPresetItem[];
  /** Stored presets per PresetType tab (pools 1..6) for live preset-name hints on all encoder tabs. */
  presetsByTab?: Partial<Record<Ma2PresetTab, ShowPresetItem[]>>;
  /** Per-attribute encoder resolution synced from grandMA2 `List Attribute` (e.g. `{ PAN: "fine", TILT: "normal" }`). */
  encoderResolutions?: Record<string, Ma2EncoderResolution>;
}

export function createEmptyPositionPresets(count = 120): ShowPresetItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: "",
    occupied: false,
    mode: undefined,
  }));
}

export function createEmptyShowfileData(): ShowfileData {
  return {
    source: "telnet",
    syncedAt: null,
    layouts: [
      {
        id: 1,
        name: "MA2 Showfile (Syncing...)",
        fixtures: [],
      },
    ],
    groups: [],
    positionPresets: createEmptyPositionPresets(120),
  };
}

export function createDefaultShowfileData(): ShowfileData {
  const backTruss: RigFixture[] = Array.from({ length: 8 }, (_, i) => ({
    id: 101 + i,
    name: `Beam Back ${i + 1}`,
    layer: "Back Truss",
    x: 15 + i * 10,
    y: 20,
    color: "#f59e0b",
  }));

  const midTruss: RigFixture[] = Array.from({ length: 6 }, (_, i) => ({
    id: 201 + i,
    name: `Beam Mid ${i + 1}`,
    layer: "Mid Truss",
    x: 20 + i * 12,
    y: 44,
    color: "#38bdf8",
  }));

  const floorBeams: RigFixture[] = Array.from({ length: 6 }, (_, i) => ({
    id: 301 + i,
    name: `Floor ${i + 1}`,
    layer: "Floor",
    x: 20 + i * 12,
    y: 72,
    color: "#a855f7",
  }));

  const defaultPresetNames: Record<number, string> = {
    1: "Home / Open",
    2: "Center Stage",
    3: "Lead Vocal",
    4: "Drum Riser",
    5: "Guitar L",
    6: "Bass / Keys R",
    7: "DJ Booth",
    8: "Audience Fan",
    9: "X-Cross",
    10: "Ceiling High",
    11: "Stage Front",
    12: "Back Wall",
  };

  const positionPresets: ShowPresetItem[] = Array.from(
    { length: 120 },
    (_, i) => {
      const id = i + 1;
      const presetName = defaultPresetNames[id];
      return {
        id,
        name: presetName ?? `Pos ${String(id).padStart(2, "0")}`,
        occupied: Boolean(presetName),
        mode: presetName ? "Selective" : undefined,
      };
    },
  );

  const groups: ShowGroupItem[] = [
    { id: 1001, name: "All Beams" },
    { id: 1002, name: "Back Truss" },
    { id: 1003, name: "Mid Truss" },
    { id: 1004, name: "Floor Rig" },
    { id: 1005, name: "Odd Beams" },
    { id: 1006, name: "Even Beams" },
    { id: 1007, name: "Stage Left" },
    { id: 1008, name: "Stage Right" },
    ...Array.from({ length: 12 }, (_, i) => ({
      id: 1009 + i,
      name: `Group ${1009 + i}`,
    })),
  ];

  return {
    source: "default",
    syncedAt: null,
    layouts: [
      {
        id: 1,
        name: "Main Rig (Contoh — Edit/Sync MA2)",
        fixtures: [...backTruss, ...midTruss, ...floorBeams],
      },
    ],
    groups,
    positionPresets,
  };
}

/**
 * Parse grandMA2 `List` text output lines from Telnet.
 */
export function parseMa2ListLines(
  kind: "fixture" | "group" | "preset" | "layout",
  rawText: string,
): Array<{ id: number; name: string }> {
  const results = new Map<number, string>();
  const lines = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (
      line.startsWith("Executing") ||
      line.startsWith("No.") ||
      line.startsWith("---") ||
      line.includes("]>") ||
      line.startsWith("Error #")
    ) {
      continue;
    }

    const presetMatch =
      kind === "preset"
        ? line.match(/^(?:Preset\s+)?2\.(\d+)\s*[:|-]?\s*(.+)$/i)
        : null;

    const genericMatch =
      presetMatch ??
      line.match(
        /^(?:(?:Fixture|Channel|Group|Layout|Preset)\s+)?(\d+)\s*[:|-]?\s+(.+)$/i,
      );

    if (!genericMatch) continue;
    const id = Number(genericMatch[1]);
    if (!Number.isFinite(id) || id <= 0) continue;

    let rawName = genericMatch[2].trim();
    const quoted = rawName.match(/"([^"]+)"/);
    if (quoted) {
      rawName = quoted[1].trim();
    } else {
      rawName = rawName.split(/\s{2,}|\t/)[0].trim();
    }

    if (rawName) {
      results.set(id, rawName);
    }
  }

  return Array.from(results.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([id, name]) => ({ id, name }));
}

function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (full, entity: string) => {
      if (entity === "amp") return "&";
      if (entity === "lt") return "<";
      if (entity === "gt") return ">";
      if (entity === "quot") return '"';
      if (entity === "apos") return "'";
      if (entity.startsWith("#x")) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : full;
      }
      if (entity.startsWith("#")) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : full;
      }
      return full;
    },
  );
}

function getAttr(attrs: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const m = attrs.match(re);
  if (!m) return null;
  return decodeXmlEntities(m[1] ?? m[2] ?? "");
}

function parseMa2HexColor(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{8}$/.test(clean)) {
    const rgb = clean.slice(0, 6);
    const alpha = clean.slice(6, 8);
    // MA2 uses "00000000" for transparent elements
    if (alpha === "00" || clean === "00000000") return undefined;
    if (rgb === "000000") return undefined;
    return `#${rgb}`;
  }
  if (/^[0-9a-f]{6}$/.test(clean)) {
    if (clean === "000000") return undefined;
    return `#${clean}`;
  }
  return undefined;
}

/**
 * Parse grandMA2 exported XML:
 * - Layout XML (`Export Layout N "..."`) with `<Group name="..."><LayoutData><SubFixtures><LayoutSubFix center_x="..." center_y="..."><Subfixture fix_id="..."/>`
 * - Patch XML (`Export 1 Thru 256 "..."` inside `CD Layers`) with `<Layer name="..."><Fixture fixture_id="..." name="...">`
 * - Preset XML (`Export Preset 2.1 Thru 2.120 "..."`) with `<Preset index="..." name="...">`
 * - Group XML (`Export Group 1 Thru 200 "..."`) with `<Group index="..." name="...">`
 */
export function parseMa2XmlExport(xmlText: string): {
  showfileName?: string;
  layoutName?: string;
  aspectRatio?: number;
  fixtures: RigFixture[];
  texts: LayoutTextElement[];
  patchNames: Map<
    string,
    {
      id: number;
      name: string;
      kind: "fixture" | "channel";
      layer?: string;
      layerNo?: number;
      fixtureNo?: number;
      fixtureType?: string;
      fixtureTypeNo?: number;
      dmxUniverse?: number;
      dmxAddress?: number;
      panOffset?: number;
      tiltOffset?: number;
      panDmxInvert?: boolean;
      tiltDmxInvert?: boolean;
      panTiltSwap?: boolean;
    }
  >;
  presets: Array<{
    id: number;
    name: string;
    fixtureKeys?: string[];
    values?: Record<string, Record<string, number>>;
  }>;
  groups: Array<{ id: number; name: string; fixtureKeys?: string[] }>;
} {
  let showfileName: string | undefined;
  const infoTag = xmlText.match(/<Info\b([^>]*)>/i);
  if (infoTag) {
    const sf = getAttr(infoTag[1], "showfile");
    if (sf?.trim()) showfileName = sf.trim();
  }
  const rawLayoutFixtures: Array<{
    id: number;
    kind: "fixture" | "channel";
    name: string;
    x: number;
    y: number;
    color?: string;
  }> = [];
  const rawTexts: Array<{ text: string; x: number; y: number }> = [];
  const patchNames = new Map<
    string,
    {
      id: number;
      name: string;
      kind: "fixture" | "channel";
      layer?: string;
      layerNo?: number;
      fixtureNo?: number;
      fixtureType?: string;
      fixtureTypeNo?: number;
      dmxUniverse?: number;
      dmxAddress?: number;
      panOffset?: number;
      tiltOffset?: number;
      panDmxInvert?: boolean;
      tiltDmxInvert?: boolean;
      panTiltSwap?: boolean;
    }
  >();
  const presets: Array<{
    id: number;
    name: string;
    fixtureKeys?: string[];
    values?: Record<string, Record<string, number>>;
  }> = [];
  const groups: Array<{ id: number; name: string; fixtureKeys?: string[] }> = [];
  let layoutName: string | undefined;

  const hasLayoutData = /<LayoutData\b/i.test(xmlText);

  const layoutTag = xmlText.match(/<Layout(?:Data)?\b([^>]*)>/i);
  if (layoutTag) {
    const n = getAttr(layoutTag[1], "name");
    if (n) layoutName = n.trim();
  }
  // Real grandMA2 layout exports put the layout name on the enclosing `<Group index="..." name="...">`
  if (!layoutName && hasLayoutData) {
    const groupWrapper = xmlText.match(/<Group\b([^>]*)>[\s\S]*?<LayoutData\b/i);
    if (groupWrapper) {
      const n = getAttr(groupWrapper[1], "name");
      if (n) layoutName = n.trim();
    }
  }

  // 1. Parse Patch Layers (<Layer name="..."><Fixture fixture_id="..." name="...">...)
  // Handles self-closing `<Layer index="0" name="Auto-Created" />` AND self-closing `<Fixture ... />`
  // so empty layers never swallow fixtures from the next layer.
  const layerRegex = /<Layer\b([^>]*?)(\/>|>([\s\S]*?)<\/Layer>)/gi;
  let match: RegExpExecArray | null;
  while ((match = layerRegex.exec(xmlText)) !== null) {
    if (match[2] === "/>") continue;
    const layerName = getAttr(match[1], "name") ?? undefined;
    const rawLayerIdx = getAttr(match[1], "index");
    const layerNo =
      rawLayerIdx !== null && Number.isInteger(Number(rawLayerIdx))
        ? Number(rawLayerIdx) + 1
        : undefined;
    const layerBody = match[3] ?? "";
    const fixRegex = /<Fixture\b([^>]*?)(\/>|>([\s\S]*?)<\/Fixture>)/gi;
    let fMatch: RegExpExecArray | null;
    while ((fMatch = fixRegex.exec(layerBody)) !== null) {
      const attrs = fMatch[1];
      const rawFixIdx = getAttr(attrs, "index");
      const fixtureNo =
        rawFixIdx !== null && Number.isInteger(Number(rawFixIdx))
          ? Number(rawFixIdx) + 1
          : undefined;
      const inner = fMatch[3] ?? "";
      const rawFixId = Number(
        getAttr(attrs, "fixture_id") ?? getAttr(attrs, "fix_id") ?? "0",
      );
      const rawChaId = Number(
        getAttr(attrs, "channel_id") ?? getAttr(attrs, "cha_id") ?? "0",
      );
      const fixId = rawFixId > 0 ? rawFixId : rawChaId;
      const kind: "fixture" | "channel" = rawFixId > 0 ? "fixture" : "channel";
      if (fixId > 0) {
        const name = getAttr(attrs, "name") ?? `${kind === "channel" ? "Ch" : "Fix"} ${fixId}`;
        const typeBlockMatch = inner.match(
          /<FixtureType\b([^>]*?)(?:\/>|>([\s\S]*?)<\/FixtureType>)/i,
        );
        let fixtureType = typeBlockMatch
          ? getAttr(typeBlockMatch[1], "name") ?? undefined
          : undefined;
        if (fixtureType && /^\d+\s+(.*)/.test(fixtureType)) {
          fixtureType = fixtureType.match(/^\d+\s+(.*)/)?.[1];
        }
        const ftNoMatch = typeBlockMatch?.[2]?.match(/<No\b[^>]*>\s*(\d+)\s*<\/No>/i);
        const fixtureTypeNo = ftNoMatch ? Number(ftNoMatch[1]) : undefined;
        // Parse grandMA2 DMX patch address: `<Address>1.001</Address>` or `<Patch address="1.001">`
        let dmxUniverse: number | undefined;
        let dmxAddress: number | undefined;
        const addrTextMatch = inner.match(/<Address\b[^>]*>([\s\S]*?)<\/Address>/i);
        const rawAddr =
          addrTextMatch?.[1]?.trim() ??
          (() => {
            const pTag = inner.match(/<Patch\b([^>]*)>/i);
            return pTag ? getAttr(pTag[1], "address") ?? undefined : undefined;
          })();
        if (rawAddr) {
          const dotMatch = rawAddr.match(/^(\d+)\.(\d+)$/);
          if (dotMatch) {
            const u = Number(dotMatch[1]);
            const a = Number(dotMatch[2]);
            if (u >= 1 && a >= 1 && a <= 512) {
              dmxUniverse = u;
              dmxAddress = a;
            }
          } else {
            const abs = Number(rawAddr);
            if (Number.isInteger(abs) && abs >= 1) {
              dmxUniverse = Math.floor((abs - 1) / 512) + 1;
              dmxAddress = ((abs - 1) % 512) + 1;
            }
          }
        }
        const subFixMatch = inner.match(/<SubFixture\b([^>]*)>/i);
        const rawPanOffset = subFixMatch ? Number(getAttr(subFixMatch[1], "pan_offset")) : NaN;
        const rawTiltOffset = subFixMatch ? Number(getAttr(subFixMatch[1], "tilt_offset")) : NaN;
        const rawPanInv = subFixMatch ? getAttr(subFixMatch[1], "pan_dmx_invert") : null;
        const rawTiltInv = subFixMatch ? getAttr(subFixMatch[1], "tilt_dmx_invert") : null;
        const rawSwap = subFixMatch ? getAttr(subFixMatch[1], "swap") : null;
        const isOn = (v: string | null) => v !== null && /^(on|true|1)$/i.test(v.trim());
        patchNames.set(`${kind}:${fixId}`, {
          id: fixId,
          name,
          kind,
          layer: layerName,
          ...(layerNo && layerNo >= 1 ? { layerNo } : {}),
          ...(fixtureNo && fixtureNo >= 1 ? { fixtureNo } : {}),
          fixtureType,
          ...(fixtureTypeNo && Number.isInteger(fixtureTypeNo) ? { fixtureTypeNo } : {}),
          dmxUniverse,
          dmxAddress,
          ...(Number.isFinite(rawPanOffset) && rawPanOffset !== 0 ? { panOffset: rawPanOffset } : {}),
          ...(Number.isFinite(rawTiltOffset) && rawTiltOffset !== 0 ? { tiltOffset: rawTiltOffset } : {}),
          ...(isOn(rawPanInv) ? { panDmxInvert: true } : {}),
          ...(isOn(rawTiltInv) ? { tiltDmxInvert: true } : {}),
          ...(isOn(rawSwap) ? { panTiltSwap: true } : {}),
        });
      }
    }
  }

  // Standalone <Fixture fixture_id="..." name="..."> outside <Layer>
  if (patchNames.size === 0) {
    const fixTagRegex = /<Fixture\b([^>]*?)(\/?>)/gi;
    while ((match = fixTagRegex.exec(xmlText)) !== null) {
      const attrs = match[1];
      const rawFixId = Number(
        getAttr(attrs, "fixture_id") ?? getAttr(attrs, "fix_id") ?? "0",
      );
      const rawChaId = Number(
        getAttr(attrs, "channel_id") ?? getAttr(attrs, "cha_id") ?? "0",
      );
      const fixId = rawFixId > 0 ? rawFixId : rawChaId;
      const kind: "fixture" | "channel" = rawFixId > 0 ? "fixture" : "channel";
      if (fixId > 0) {
        const name = getAttr(attrs, "name") ?? `${kind === "channel" ? "Ch" : "Fix"} ${fixId}`;
        patchNames.set(`${kind}:${fixId}`, { id: fixId, name, kind });
      }
    }
  }

  // 2. Parse LayoutSubFix -> <Subfixture fix_id="..."> (real MA2) OR <SubFix fix_id="...">
  const subFixRegex = /<LayoutSubFix\b([^>]*)>([\s\S]*?)<\/LayoutSubFix>/gi;
  while ((match = subFixRegex.exec(xmlText)) !== null) {
    const outerAttrs = match[1];
    const inner = match[2];
    const xRaw = Number(
      getAttr(outerAttrs, "center_x") ?? getAttr(outerAttrs, "x") ?? "0",
    );
    const yRaw = Number(
      getAttr(outerAttrs, "center_y") ?? getAttr(outerAttrs, "y") ?? "0",
    );
    const color =
      parseMa2HexColor(getAttr(outerAttrs, "border_color")) ??
      parseMa2HexColor(getAttr(outerAttrs, "background_color"));
    const subTag =
      inner.match(/<Subfixture\b([^>]*)>/i) ??
      inner.match(/<SubFix\b([^>]*)>/i);
    const innerAttrs = subTag ? subTag[1] : outerAttrs;
    const rawFixId = Number(
      getAttr(innerAttrs, "fix_id") ?? getAttr(outerAttrs, "fix_id") ?? "0",
    );
    const rawChaId = Number(
      getAttr(innerAttrs, "cha_id") ?? getAttr(outerAttrs, "cha_id") ?? "0",
    );
    const fixId = rawFixId > 0 ? rawFixId : rawChaId;
    const subKind: "fixture" | "channel" = rawFixId > 0 ? "fixture" : "channel";
    if (fixId > 0) {
      const compositeKey = `${subKind}:${fixId}`;
      const patchMeta = patchNames.get(compositeKey);
      const kind = patchMeta?.kind ?? subKind;
      const name =
        patchMeta?.name ??
        getAttr(innerAttrs, "name") ??
        getAttr(outerAttrs, "name") ??
        `${kind === "channel" ? "Ch" : "Fix"} ${fixId}`;
      rawLayoutFixtures.push({ id: fixId, kind, name, x: xRaw, y: yRaw, color });
    }
  }

  // 2b. Parse Layout <Texts><LayoutElement text="..." center_x="..." center_y="..." /></Texts>
  const textsBlock = xmlText.match(/<Texts\b[^>]*>([\s\S]*?)<\/Texts>/i);
  if (textsBlock) {
    const elemRegex = /<LayoutElement\b([^>]*?)(\/>|>)/gi;
    while ((match = elemRegex.exec(textsBlock[1])) !== null) {
      const attrs = match[1];
      const text = getAttr(attrs, "text")?.trim();
      if (!text) continue;
      const xRaw = Number(getAttr(attrs, "center_x") ?? getAttr(attrs, "x") ?? "NaN");
      const yRaw = Number(getAttr(attrs, "center_y") ?? getAttr(attrs, "y") ?? "NaN");
      if (Number.isFinite(xRaw) && Number.isFinite(yRaw)) {
        rawTexts.push({ text, x: xRaw, y: yRaw });
      }
    }
  }

  // Fallback: if Patch XML was imported directly without Layout XML, create grid from Patch
  if (rawLayoutFixtures.length === 0 && patchNames.size > 0) {
    let idx = 0;
    const sortedEntries = Array.from(patchNames.values()).sort((a, b) =>
      a.kind !== b.kind ? a.kind.localeCompare(b.kind) : a.id - b.id,
    );
    for (const meta of sortedEntries) {
      const col = idx % 8;
      const row = Math.floor(idx / 8);
      rawLayoutFixtures.push({
        id: meta.id,
        kind: meta.kind,
        name: meta.name,
        x: col,
        y: -row,
      });
      idx += 1;
    }
  }

  // Normalize Layout X/Y coords into stage percentage (5..95 width, 8..92 height)
  const normalizedFixtures: RigFixture[] = [];
  const normalizedTexts: LayoutTextElement[] = [];
  let aspectRatio: number | undefined;
  if (rawLayoutFixtures.length > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const f of rawLayoutFixtures) {
      if (f.x < minX) minX = f.x;
      if (f.x > maxX) maxX = f.x;
      if (f.y < minY) minY = f.y;
      if (f.y > maxY) maxY = f.y;
    }
    for (const t of rawTexts) {
      if (t.x < minX) minX = t.x;
      if (t.x > maxX) maxX = t.x;
      if (t.y < minY) minY = t.y;
      if (t.y > maxY) maxY = t.y;
    }
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    if (spanX > 0.001 && spanY > 0.001) {
      aspectRatio = Math.round((spanX / spanY) * 1000) / 1000;
    }
    const seen = new Set<string>();

    // grandMA2 Layout View uses Y-down coordinates (more negative center_y = higher on screen)
    for (const f of rawLayoutFixtures) {
      const dedupeKey = `${f.kind}:${f.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const patchMeta = patchNames.get(dedupeKey);
      const nx = spanX <= 0.001 ? 50 : 5 + ((f.x - minX) / spanX) * 90;
      const ny = spanY <= 0.001 ? 50 : 8 + ((f.y - minY) / spanY) * 84;
      normalizedFixtures.push({
        id: f.id,
        kind: patchMeta?.kind ?? f.kind,
        name: patchMeta?.name ?? f.name,
        layer: patchMeta?.layer,
        fixtureType: patchMeta?.fixtureType,
        dmxUniverse: patchMeta?.dmxUniverse,
        dmxAddress: patchMeta?.dmxAddress,
        x: Math.round(nx * 10) / 10,
        y: Math.round(ny * 10) / 10,
        color: f.color ?? "#f59e0b",
      });
    }

    for (const t of rawTexts) {
      const nx = spanX <= 0.001 ? 50 : 5 + ((t.x - minX) / spanX) * 90;
      const ny = spanY <= 0.001 ? 50 : 8 + ((t.y - minY) / spanY) * 84;
      normalizedTexts.push({
        text: t.text,
        x: Math.round(nx * 10) / 10,
        y: Math.round(ny * 10) / 10,
      });
    }
  }

  // 3. Parse Preset blocks: <Preset index="0" name="...">...</Preset>
  // Also extract exact member fixtureKeys (`<Channel fixture_id="..." />`) for auto-selection on Selfix.
  const presetBlockRegex = /<Preset\b([^>]*?)(\/>|>([\s\S]*?)<\/Preset>)/gi;
  while ((match = presetBlockRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const isSelfClosing = match[2] === "/>";
    const body = isSelfClosing ? "" : (match[3] ?? "");
    const indexAttr = getAttr(attrs, "index");
    const idAttr = getAttr(attrs, "id");
    const name = getAttr(attrs, "name");
    const numericId =
      indexAttr !== null
        ? Number(indexAttr) + 1
        : idAttr !== null
          ? Number(idAttr)
          : 0;
    if (Number.isFinite(numericId) && numericId > 0) {
      const seenKeys = new Set<string>();
      const fixtureKeys: string[] = [];
      const presetValues: Record<string, Record<string, number>> = {};
      const pvRegex = /<PresetValue\b([^>]*?)>([\s\S]*?)<\/PresetValue>/gi;
      let pvMatch: RegExpExecArray | null;
      while ((pvMatch = pvRegex.exec(body)) !== null) {
        const valNum = Number(getAttr(pvMatch[1], "Value"));
        if (!Number.isFinite(valNum)) continue;
        const pvBody = pvMatch[2];
        const chTagRegex = /<Channel\b([^>]*?)(\/?>)/gi;
        let chTag: RegExpExecArray | null;
        while ((chTag = chTagRegex.exec(pvBody)) !== null) {
          const chAttrs = chTag[1];
          const fixId = Number(getAttr(chAttrs, "fixture_id") ?? getAttr(chAttrs, "fix_id") ?? "0");
          const chaId = Number(getAttr(chAttrs, "channel_id") ?? getAttr(chAttrs, "cha_id") ?? "0");
          const attrName = (getAttr(chAttrs, "attribute_name") ?? "").trim().toUpperCase();
          const key =
            fixId > 0
              ? `fixture:${fixId}`
              : chaId > 0
                ? `channel:${chaId}`
                : null;
          if (!key || !attrName) continue;
          if (!presetValues[key]) presetValues[key] = {};
          presetValues[key][attrName] = Math.round(valNum * 100) / 100;
        }
      }
      const chRegex = /<Channel\b([^>]*?)(\/?>)/gi;
      let chMatch: RegExpExecArray | null;
      while ((chMatch = chRegex.exec(body)) !== null) {
        const chAttrs = chMatch[1];
        const fixId = Number(getAttr(chAttrs, "fixture_id") ?? getAttr(chAttrs, "fix_id") ?? "0");
        const chaId = Number(getAttr(chAttrs, "channel_id") ?? getAttr(chAttrs, "cha_id") ?? "0");
        const key =
          fixId > 0
            ? `fixture:${fixId}`
            : chaId > 0
              ? `channel:${chaId}`
              : null;
        if (key && !seenKeys.has(key)) {
          seenKeys.add(key);
          fixtureKeys.push(key);
        }
      }
      presets.push({
        id: numericId,
        name: name?.trim() || `Pos ${numericId}`,
        ...(fixtureKeys.length > 0 ? { fixtureKeys } : {}),
        ...(Object.keys(presetValues).length > 0 ? { values: presetValues } : {}),
      });
    }
  }

  // 4. Parse Group tags, skipping only `<Group>...</Group>` wrappers that embed `<LayoutData>`
  // Also extract exact `<Subfixture fix_id="..." />` order for auto-selection on Group press.
  const groupBlockRegex = /<Group\b([^>]*?)(\/>|>([\s\S]*?)<\/Group>)/gi;
  while ((match = groupBlockRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const isSelfClosing = match[2] === "/>";
    const body = isSelfClosing ? "" : (match[3] ?? "");
    if (/<LayoutData\b/i.test(body)) continue;
    const indexAttr = getAttr(attrs, "index");
    const idAttr = getAttr(attrs, "id");
    const name = getAttr(attrs, "name");
    const numericId =
      indexAttr !== null
        ? Number(indexAttr) + 1
        : idAttr !== null
          ? Number(idAttr)
          : 0;
    if (Number.isFinite(numericId) && numericId > 0) {
      const seenKeys = new Set<string>();
      const fixtureKeys: string[] = [];
      const sfRegex = /<Subfixture\b([^>]*?)(\/?>)/gi;
      let sfMatch: RegExpExecArray | null;
      while ((sfMatch = sfRegex.exec(body)) !== null) {
        const sfAttrs = sfMatch[1];
        const fixId = Number(getAttr(sfAttrs, "fix_id") ?? getAttr(sfAttrs, "fixture_id") ?? "0");
        const chaId = Number(getAttr(sfAttrs, "cha_id") ?? getAttr(sfAttrs, "channel_id") ?? "0");
        const key =
          fixId > 0
            ? `fixture:${fixId}`
            : chaId > 0
              ? `channel:${chaId}`
              : null;
        if (key && !seenKeys.has(key)) {
          seenKeys.add(key);
          fixtureKeys.push(key);
        }
      }
      groups.push({
        id: numericId,
        name: name?.trim() || `Group ${numericId}`,
        ...(fixtureKeys.length > 0 ? { fixtureKeys } : {}),
      });
    }
  }

  return {
    showfileName,
    layoutName,
    aspectRatio,
    fixtures: normalizedFixtures,
    texts: normalizedTexts,
    patchNames,
    presets,
    groups,
  };
}

function normalizeFixtureTypeKey(name: string): string {
  return name.replace(/^\d+\s+/, "").trim().toLowerCase();
}

const VALID_MA2_PRESET_TABS = new Set<Ma2PresetTab>([
  "DIMMER",
  "POSITION",
  "GOBO",
  "COLOR",
  "BEAM",
  "FOCUS",
  "CONTROL",
]);

/**
 * Maps a grandMA2 attribute name to its canonical PresetType tab when XML
 * `preset="..."` metadata is unavailable (e.g. encrypted `.xmlp` `List` output).
 */
export function inferMa2PresetType(
  attrName: string,
  xmlPreset?: string | null,
): Ma2PresetTab {
  if (xmlPreset) {
    const upper = xmlPreset.trim().toUpperCase();
    if (VALID_MA2_PRESET_TABS.has(upper as Ma2PresetTab)) {
      return upper as Ma2PresetTab;
    }
    if (upper === "SHAPERS") return "BEAM";
    if (upper === "VIDEO") return "CONTROL";
  }
  const a = attrName.trim().toUpperCase();
  if (a === "DIM" || a === "DIM2" || a.startsWith("DIMMER")) return "DIMMER";
  if (a === "PAN" || a === "TILT" || a === "POSITION" || a === "POS" || a.startsWith("MP_")) {
    return "POSITION";
  }
  if (a.startsWith("GOBO")) return "GOBO";
  if (
    a.startsWith("COLOR") ||
    a.startsWith("RGB") ||
    a.startsWith("CMY") ||
    a.startsWith("HSB") ||
    a === "CTO" ||
    a === "CTB" ||
    a === "CTC" ||
    a === "WHITE" ||
    a === "AMBER" ||
    a === "UV" ||
    a === "LIME"
  ) {
    return "COLOR";
  }
  if (a.startsWith("ZOOM") || a.startsWith("FOCUS")) return "FOCUS";
  if (
    a.startsWith("SHUTTER") ||
    a.startsWith("STROBE") ||
    a.startsWith("IRIS") ||
    a.startsWith("PRISMA") ||
    a.startsWith("PRISM") ||
    a.startsWith("EFFECT") ||
    a.startsWith("FROST") ||
    a.startsWith("BLADE") ||
    a.startsWith("SHAPER") ||
    a === "EDGE" ||
    a === "DIFFUSION"
  ) {
    return "BEAM";
  }
  return "CONTROL";
}

function formatAttributeDisplayLabel(attrName: string, parenLabel?: string): string {
  if (parenLabel?.trim()) return parenLabel.trim();
  const upper = attrName.toUpperCase();
  if (upper === "DIM") return "Dim";
  if (upper === "PAN") return "Pan";
  if (upper === "TILT") return "Tilt";
  if (upper === "COLORRGB1") return "R";
  if (upper === "COLORRGB2") return "G";
  if (upper === "COLORRGB3") return "B";
  if (upper === "COLORRGB4") return "A";
  if (upper === "COLORRGB5") return "W";
  if (upper === "COLORRGB6") return "UV/W";
  if (upper === "COLOR1") return "Color1";
  if (upper === "COLOR2") return "Color2";
  if (upper === "GOBO1") return "Gobo1";
  if (upper === "GOBO2") return "Gobo2";
  if (upper === "SHUTTER") return "Shutter";
  if (upper === "FROST") return "Frost";
  if (upper === "FOCUS") return "Focus";
  if (upper === "ZOOM") return "Zoom";
  return attrName
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Parses grandMA2 `<FixtureType>` definitions to extract 1-based DMX channel
 * offsets for Dimmer, Pan/Tilt (coarse + fine + degree range), RGB/CMY, and
 * the full attribute list grouped by PresetType.
 */
export function parseMa2FixtureTypesXml(
  xmlText: string,
): Map<string, FixtureDmxChannels> {
  const result = new Map<string, FixtureDmxChannels>();
  if (!xmlText || !xmlText.includes("<")) return result;

  const ftRegex = /<FixtureType\b([^>]*?)(\/>|>([\s\S]*?)<\/FixtureType>)/gi;
  let ftMatch: RegExpExecArray | null;
  while ((ftMatch = ftRegex.exec(xmlText)) !== null) {
    if (ftMatch[2] === "/>") continue;
    const ftAttrs = ftMatch[1];
    const rawName = getAttr(ftAttrs, "name");
    if (!rawName) continue;
    const rawMode = getAttr(ftAttrs, "mode")?.trim() || "";
    const rawIndex = getAttr(ftAttrs, "index");
    const ftNo = rawIndex !== null ? Number(rawIndex) + 1 : NaN;
    const body = ftMatch[3] ?? "";
    const channels: FixtureDmxChannels = {};
    const attributes: FixtureAttributeDef[] = [];
    const seenAttrs = new Set<string>();

    const ctRegex = /<ChannelType\b([^>]*?)(\/>|>([\s\S]*?)<\/ChannelType>)/gi;
    let ctMatch: RegExpExecArray | null;
    while ((ctMatch = ctRegex.exec(body)) !== null) {
      const attrs = ctMatch[1];
      const ctBody = ctMatch[3] ?? "";
      const attrName = (getAttr(attrs, "attribute") ?? "").toUpperCase();
      const xmlPreset = getAttr(attrs, "preset");
      const coarseRaw = getAttr(attrs, "coarse");
      const fineRaw = getAttr(attrs, "fine");
      const coarse = coarseRaw ? Number(coarseRaw) : 0;
      const fine = fineRaw ? Number(fineRaw) : 0;
      if (!attrName || !Number.isInteger(coarse) || coarse < 1) continue;

      const cfMatch = ctBody.match(/<ChannelFunction\b([^>]*?)>/i);
      // Real grandMA2 3.9.61 stores the console encoder range in `from`/`to`
      // (`physfrom`/`physto` is 3D stage angle). Fall back to `from_phys`/`to_phys` for older XML.
      const fromVal = cfMatch
        ? Number(getAttr(cfMatch[1], "from") ?? getAttr(cfMatch[1], "from_phys"))
        : NaN;
      const toVal = cfMatch
        ? Number(getAttr(cfMatch[1], "to") ?? getAttr(cfMatch[1], "to_phys"))
        : NaN;

      if (!seenAttrs.has(attrName)) {
        seenAttrs.add(attrName);
        const xmlSets: FixtureChannelSet[] = [];
        const csRegex = /<ChannelSet\b([^>]*?)\/?>/gi;
        let csMatch: RegExpExecArray | null;
        while ((csMatch = csRegex.exec(ctBody)) !== null && xmlSets.length < 64) {
          const csAttrs = csMatch[1];
          const setName = getAttr(csAttrs, "name")?.trim();
          if (!setName) continue;
          const fromDmxRaw = getAttr(csAttrs, "from_dmx");
          const toDmxRaw = getAttr(csAttrs, "to_dmx");
          const fromDmx = fromDmxRaw !== null ? Number(fromDmxRaw) : NaN;
          const toDmx = toDmxRaw !== null ? Number(toDmxRaw) : fromDmx;
          if (!Number.isFinite(fromDmx)) continue;
          const safeToDmx = Number.isFinite(toDmx) ? toDmx : fromDmx;
          xmlSets.push({
            name: setName,
            from: Math.round((fromDmx / 255) * 10000) / 100,
            to: Math.round((safeToDmx / 255) * 10000) / 100,
            fromDmx,
            toDmx: safeToDmx,
          });
        }
        attributes.push({
          attr: attrName,
          display: formatAttributeDisplayLabel(attrName),
          preset: inferMa2PresetType(attrName, xmlPreset),
          coarse,
          ...(Number.isInteger(fine) && fine >= 1 ? { fine } : {}),
          ...(Number.isFinite(fromVal) && Number.isFinite(toVal) && fromVal !== toVal
            ? { from: fromVal, to: toVal }
            : {}),
          ...(xmlSets.length > 0 ? { sets: xmlSets } : {}),
        });
      }

      if (attrName === "DIM" && !channels.dim) {
        channels.dim = coarse;
      } else if (attrName === "PAN" && !channels.pan) {
        channels.pan = coarse;
        if (Number.isInteger(fine) && fine >= 1) channels.panFine = fine;
        if (Number.isFinite(fromVal) && Number.isFinite(toVal) && fromVal !== toVal) {
          channels.panMinDeg = fromVal;
          channels.panMaxDeg = toVal;
        }
      } else if (attrName === "TILT" && !channels.tilt) {
        channels.tilt = coarse;
        if (Number.isInteger(fine) && fine >= 1) channels.tiltFine = fine;
        if (Number.isFinite(fromVal) && Number.isFinite(toVal) && fromVal !== toVal) {
          channels.tiltMinDeg = fromVal;
          channels.tiltMaxDeg = toVal;
        }
      } else if (attrName === "COLORRGB1" && !channels.red) {
        channels.red = coarse;
      } else if (attrName === "COLORRGB2" && !channels.green) {
        channels.green = coarse;
      } else if (attrName === "COLORRGB3" && !channels.blue) {
        channels.blue = coarse;
      } else if (attrName === "COLORCMY1" && !channels.cyan) {
        channels.cyan = coarse;
      } else if (attrName === "COLORCMY2" && !channels.magenta) {
        channels.magenta = coarse;
      } else if (attrName === "COLORCMY3" && !channels.yellow) {
        channels.yellow = coarse;
      }
    }

    if (attributes.length > 0) {
      channels.attributes = attributes;
    }

    if (Object.keys(channels).length > 0) {
      const nameKey = normalizeFixtureTypeKey(rawName);
      if (rawMode) {
        result.set(normalizeFixtureTypeKey(`${rawName} ${rawMode}`), channels);
      }
      if (!result.has(nameKey)) {
        result.set(nameKey, channels);
      }
      if (Number.isInteger(ftNo) && ftNo >= 1) {
        result.set(`#${ftNo}`, channels);
      }
    }
  }

  return result;
}

function toHex2(val: number): string {
  return Math.max(0, Math.min(255, Math.round(val)))
    .toString(16)
    .padStart(2, "0");
}

export interface SubFixturePatchProps {
  panOffset?: number;
  tiltOffset?: number;
  panDmxInvert?: boolean;
  tiltDmxInvert?: boolean;
  panTiltSwap?: boolean;
}

/**
 * Parses grandMA2 `List` output inside `EditSetup/Layers X/<Layer>/<Fixture>`
 * using header column offsets so multi-word fixture names/types never shift columns.
 */
export function parseMa2SubFixtureListProps(
  rawText: string,
): SubFixturePatchProps | null {
  const lines = rawText.replace(/\r/g, "\n").split("\n");
  const headerIdx = lines.findIndex(
    (line) => line.includes("PanOffset") && line.includes("TiltOffset"),
  );
  if (headerIdx === -1) return null;
  const header = lines[headerIdx];

  const colNames = [
    "PanDMXInvert",
    "TiltDMXInvert",
    "PanEnc.Invert",
    "TiltEnc.Invert",
    "PanOffset",
    "TiltOffset",
    "Swap",
    "BitmapDisable",
  ];
  const cols = colNames
    .map((name) => ({ name, start: header.indexOf(name) }))
    .filter((c) => c.start >= 0)
    .sort((a, b) => a.start - b.start);

  const rowLine = lines
    .slice(headerIdx + 1)
    .find((line) => /^\s*SubFixture\b/i.test(line));
  if (!rowLine) return null;

  const readCol = (name: string): string => {
    const idx = cols.findIndex((c) => c.name === name);
    if (idx === -1) return "";
    const start = cols[idx].start;
    const end = idx + 1 < cols.length ? cols[idx + 1].start : rowLine.length;
    return rowLine.slice(start, end).trim();
  };

  const panOffset = Number(readCol("PanOffset"));
  const tiltOffset = Number(readCol("TiltOffset"));
  const panDmxInvert = /^on$/i.test(readCol("PanDMXInvert"));
  const tiltDmxInvert = /^on$/i.test(readCol("TiltDMXInvert"));
  const panTiltSwap = /^on$/i.test(readCol("Swap"));

  return {
    ...(Number.isFinite(panOffset) && panOffset !== 0 ? { panOffset } : {}),
    ...(Number.isFinite(tiltOffset) && tiltOffset !== 0 ? { tiltOffset } : {}),
    ...(panDmxInvert ? { panDmxInvert: true } : {}),
    ...(tiltDmxInvert ? { tiltDmxInvert: true } : {}),
    ...(panTiltSwap ? { panTiltSwap: true } : {}),
  };
}

export interface ParsedChannelTypesList {
  channels: FixtureDmxChannels;
  panChannelNo?: number;
  tiltChannelNo?: number;
  channelNoByAttr: Record<string, number>;
}

/**
 * Parses grandMA2 `List` output inside `EditSetup/FixtureTypes/<No>/Modules/1`.
 * Works for encrypted manufacturer library (.xmlp) FixtureTypes whose XML export
 * omits `<FixtureType>` elements inside `<Encrypted_>`.
 */
export function parseMa2ChannelTypesList(
  rawText: string,
): ParsedChannelTypesList | null {
  const lines = rawText.replace(/\r/g, "\n").split("\n");
  const headerIdx = lines.findIndex(
    (line) =>
      /\bAttrib\b/.test(line) &&
      /\bCoarse\b/.test(line) &&
      /\bNo\./.test(line),
  );
  if (headerIdx === -1) return null;
  const header = lines[headerIdx];

  const colPatterns: Array<{ name: string; re: RegExp }> = [
    { name: "No", re: /\bNo\./ },
    { name: "Attrib", re: /\bAttrib\b/ },
    { name: "Break", re: /\bBreak\b/ },
    { name: "Coarse", re: /\bCoarse\b/ },
    { name: "Fine", re: /\bFine\b/ },
    { name: "Ultra", re: /\bUltra\b/ },
    { name: "Default", re: /\bDefault\b/ },
  ];
  const cols = colPatterns
    .map(({ name, re }) => {
      const m = re.exec(header);
      return { name, start: m ? m.index : -1 };
    })
    .filter((c) => c.start >= 0)
    .sort((a, b) => a.start - b.start);

  const readCol = (line: string, name: string): string => {
    const idx = cols.findIndex((c) => c.name === name);
    if (idx === -1) return "";
    const start = cols[idx].start;
    const end = idx + 1 < cols.length ? cols[idx + 1].start : line.length;
    return line.slice(start, end).trim();
  };

  const channels: FixtureDmxChannels = {};
  const attributes: FixtureAttributeDef[] = [];
  const seenAttrs = new Set<string>();
  const channelNoByAttr: Record<string, number> = {};
  let panChannelNo: number | undefined;
  let tiltChannelNo: number | undefined;

  for (const line of lines.slice(headerIdx + 1)) {
    if (!/^\s*ChannelType\b/i.test(line)) continue;
    const noVal = Number(readCol(line, "No"));
    const attribRaw = readCol(line, "Attrib");
    const attrName = attribRaw.split(/\s+/)[0]?.toUpperCase() ?? "";
    const parenMatch = attribRaw.match(/\(([^)]+)\)/);
    const coarse = Number(readCol(line, "Coarse"));
    const fineRaw = readCol(line, "Fine");
    const fine = /^\d+$/.test(fineRaw) ? Number(fineRaw) : 0;
    if (!attrName || !Number.isInteger(coarse) || coarse < 1) continue;

    if (Number.isInteger(noVal) && noVal >= 1 && !channelNoByAttr[attrName]) {
      channelNoByAttr[attrName] = noVal;
    }

    if (!seenAttrs.has(attrName)) {
      seenAttrs.add(attrName);
      attributes.push({
        attr: attrName,
        display: formatAttributeDisplayLabel(attrName, parenMatch?.[1]),
        preset: inferMa2PresetType(attrName),
        coarse,
        ...(Number.isInteger(fine) && fine >= 1 ? { fine } : {}),
      });
    }

    if (attrName === "DIM" && !channels.dim) {
      channels.dim = coarse;
    } else if (attrName === "PAN" && !channels.pan) {
      channels.pan = coarse;
      if (Number.isInteger(fine) && fine >= 1) channels.panFine = fine;
      if (Number.isInteger(noVal) && noVal >= 1) panChannelNo = noVal;
    } else if (attrName === "TILT" && !channels.tilt) {
      channels.tilt = coarse;
      if (Number.isInteger(fine) && fine >= 1) channels.tiltFine = fine;
      if (Number.isInteger(noVal) && noVal >= 1) tiltChannelNo = noVal;
    } else if (attrName === "COLORRGB1" && !channels.red) {
      channels.red = coarse;
    } else if (attrName === "COLORRGB2" && !channels.green) {
      channels.green = coarse;
    } else if (attrName === "COLORRGB3" && !channels.blue) {
      channels.blue = coarse;
    } else if (attrName === "COLORCMY1" && !channels.cyan) {
      channels.cyan = coarse;
    } else if (attrName === "COLORCMY2" && !channels.magenta) {
      channels.magenta = coarse;
    } else if (attrName === "COLORCMY3" && !channels.yellow) {
      channels.yellow = coarse;
    }
  }

  if (attributes.length > 0) {
    channels.attributes = attributes;
  }

  if (Object.keys(channels).length === 0) return null;
  return { channels, panChannelNo, tiltChannelNo, channelNoByAttr };
}

/**
 * Parses the exact grandMA2 PresetType tab from `List Attribute "<name>"`
 * using the `IdentifiedAs` column (e.g. `"Dimmer -> Curve"` -> `"DIMMER"`).
 */
export function parseMa2AttributePresetType(
  rawText: string,
): Ma2PresetTab | null {
  const lines = rawText.replace(/\r/g, "\n").split("\n");
  const headerIdx = lines.findIndex((line) => /\bIdentifiedAs\b/.test(line));
  if (headerIdx === -1) return null;
  const header = lines[headerIdx];
  const idMatch = /\bIdentifiedAs\b/.exec(header);
  if (!idMatch) return null;
  const start = idMatch.index;
  const rowLine = lines
    .slice(headerIdx + 1)
    .find((line) => /^\s*Attribute\b/i.test(line));
  if (!rowLine) return null;
  const identified = rowLine.slice(start).trim();
  const arrowLeft = identified.split("->")[0]?.trim() ?? "";
  if (!arrowLeft) return null;
  const upper = arrowLeft.toUpperCase();
  if (VALID_MA2_PRESET_TABS.has(upper as Ma2PresetTab)) {
    return upper as Ma2PresetTab;
  }
  if (upper === "SHAPERS") return "BEAM";
  if (upper === "VIDEO") return "CONTROL";
  return null;
}

/**
 * Parses the exact grandMA2 EncoderResolution (`Normal` / `Fine` / `Ultra`)
 * from `List Attribute "<name>"` output.
 */
export function parseMa2AttributeEncoderResolution(
  rawText: string,
): Ma2EncoderResolution | null {
  const map = parseMa2AttributeEncoderResolutions(rawText);
  const firstVal = Object.values(map)[0];
  return firstVal ?? null;
}

/**
 * Parses all attribute rows from `List Attribute *` (or single `List Attribute "<name>"`)
 * into an uppercase-keyed map (e.g. `{ PAN: "fine", TILT: "normal" }`).
 */
export function parseMa2AttributeEncoderResolutions(
  rawText: string,
): Record<string, Ma2EncoderResolution> {
  const out: Record<string, Ma2EncoderResolution> = {};
  const lines = rawText.replace(/\r/g, "\n").split("\n");
  const headerIdx = lines.findIndex((line) => /\bEncoderResolution\b/i.test(line));
  if (headerIdx === -1) return out;
  const header = lines[headerIdx];
  const colMatch = /\bEncoderResolution\b/i.exec(header);
  if (!colMatch) return out;

  for (const rowLine of lines.slice(headerIdx + 1)) {
    const attrMatch = /^\s*Attribute\s+\d+\s+(\S+)/i.exec(rowLine);
    if (!attrMatch) continue;
    const attrName = attrMatch[1].replace(/^"|"$/g, "").toUpperCase();
    if (!attrName) continue;

    let token: string | undefined = rowLine
      .slice(colMatch.index)
      .trim()
      .split(/\s+/)[0]
      ?.toLowerCase();
    if (token !== "normal" && token !== "fine" && token !== "ultra") {
      // Fallback when a wide column value shifts EncoderResolution left/right slightly.
      const fallback = rowLine
        .slice(Math.max(0, colMatch.index - 24))
        .match(/\b(Normal|Fine|Ultra)\b/i);
      token = fallback ? fallback[1].toLowerCase() : undefined;
    }
    if (token === "normal" || token === "fine" || token === "ultra") {
      out[attrName] = token;
    }
  }
  return out;
}

/**
 * Parses `ChannelFunction` rows from `EditSetup/FixtureTypes/<No>/Modules/1/<ChannelTypeNo>` `List`.
 */
export function parseMa2ChannelFunctionsList(
  rawText: string,
): Array<{ no: number; name: string; from: number; to: number }> {
  const lines = rawText.replace(/\r/g, "\n").split("\n");
  const headerIdx = lines.findIndex(
    (line) => /\bNo\./.test(line) && /\bFrom\b/.test(line) && /\bTo\b/.test(line),
  );
  if (headerIdx === -1) return [];
  const header = lines[headerIdx];
  const colPatterns: Array<{ name: string; re: RegExp }> = [
    { name: "No", re: /\bNo\./ },
    { name: "SubAttrib", re: /\bSubAttrib\b/ },
    { name: "Name", re: /\bName\b/ },
    { name: "Wheel", re: /\bWheel\b/ },
    { name: "From", re: /\bFrom\b/ },
    { name: "To", re: /\bTo\b/ },
    { name: "FromDMX", re: /\bFromDMX\b/ },
  ];
  const cols = colPatterns
    .map(({ name, re }) => {
      const m = re.exec(header);
      return { name, start: m ? m.index : -1 };
    })
    .filter((c) => c.start >= 0)
    .sort((a, b) => a.start - b.start);

  const readCol = (line: string, name: string): string => {
    const idx = cols.findIndex((c) => c.name === name);
    if (idx === -1) return "";
    const start = cols[idx].start;
    const end = idx + 1 < cols.length ? cols[idx + 1].start : line.length;
    return line.slice(start, end).trim();
  };

  const result: Array<{ no: number; name: string; from: number; to: number }> = [];
  for (const line of lines.slice(headerIdx + 1)) {
    if (!/^\s*ChannelFunction\b/i.test(line)) continue;
    const no = Number(readCol(line, "No"));
    const from = Number(readCol(line, "From"));
    const to = Number(readCol(line, "To"));
    if (!Number.isInteger(no) || no < 1) continue;
    result.push({
      no,
      name: readCol(line, "Name"),
      from: Number.isFinite(from) ? from : 0,
      to: Number.isFinite(to) ? to : 100,
    });
  }
  return result;
}

/**
 * Parses `ChannelSet` rows from `EditSetup/FixtureTypes/<No>/Modules/1/<CT>/<CF>` `List`.
 */
export function parseMa2ChannelSetsList(rawText: string): FixtureChannelSet[] {
  const lines = rawText.replace(/\r/g, "\n").split("\n");
  const headerIdx = lines.findIndex(
    (line) =>
      /\bName\b/.test(line) &&
      /\bFrom\b/.test(line) &&
      /\bTo\b/.test(line) &&
      /\bFromDMX\b/.test(line),
  );
  if (headerIdx === -1) return [];
  const header = lines[headerIdx];
  const colPatterns: Array<{ name: string; re: RegExp }> = [
    { name: "Name", re: /\bName\b/ },
    { name: "From", re: /\bFrom\b/ },
    { name: "To", re: /\bTo\b/ },
    { name: "FromDMX", re: /\bFromDMX\b/ },
    { name: "ToDMX", re: /\bToDMX\b/ },
    { name: "SlotNo", re: /\bSlotNo\b/ },
  ];
  const cols = colPatterns
    .map(({ name, re }) => {
      const m = re.exec(header);
      return { name, start: m ? m.index : -1 };
    })
    .filter((c) => c.start >= 0)
    .sort((a, b) => a.start - b.start);

  const readCol = (line: string, name: string): string => {
    const idx = cols.findIndex((c) => c.name === name);
    if (idx === -1) return "";
    const start = cols[idx].start;
    const end = idx + 1 < cols.length ? cols[idx + 1].start : line.length;
    return line.slice(start, end).trim();
  };

  const result: FixtureChannelSet[] = [];
  for (const line of lines.slice(headerIdx + 1)) {
    if (!/^\s*ChannelSet\b/i.test(line)) continue;
    const name = readCol(line, "Name");
    const from = Number(readCol(line, "From"));
    const to = Number(readCol(line, "To"));
    const fromDmx = Number(readCol(line, "FromDMX"));
    const toDmx = Number(readCol(line, "ToDMX"));
    if (!name || !Number.isFinite(from) || !Number.isFinite(to)) continue;
    result.push({
      name,
      from,
      to,
      fromDmx: Number.isFinite(fromDmx) ? fromDmx : Math.round((from / 100) * 255),
      toDmx: Number.isFinite(toDmx) ? toDmx : Math.round((to / 100) * 255),
    });
    if (result.length >= 64) break;
  }
  return result;
}

/**
 * Parses `From` and `To` encoder range from grandMA2 `List` output inside
 * `EditSetup/FixtureTypes/<No>/Modules/1/<ChannelTypeNo>`.
 */
export function parseMa2ChannelFunctionRange(
  rawText: string,
): { from: number; to: number } | null {
  const lines = rawText.replace(/\r/g, "\n").split("\n");
  const headerIdx = lines.findIndex(
    (line) => /\bFrom\b/.test(line) && /\bTo\b/.test(line),
  );
  if (headerIdx === -1) return null;
  const header = lines[headerIdx];

  const colPatterns: Array<{ name: string; re: RegExp }> = [
    { name: "From", re: /\bFrom\b/ },
    { name: "To", re: /\bTo\b/ },
    { name: "FromDMX", re: /\bFromDMX\b/ },
    { name: "ToDMX", re: /\bToDMX\b/ },
  ];
  const cols = colPatterns
    .map(({ name, re }) => {
      const m = re.exec(header);
      return { name, start: m ? m.index : -1 };
    })
    .filter((c) => c.start >= 0)
    .sort((a, b) => a.start - b.start);

  const rowLine = lines
    .slice(headerIdx + 1)
    .find((line) => /^\s*ChannelFunction\b/i.test(line));
  if (!rowLine) return null;

  const readCol = (name: string): string => {
    const idx = cols.findIndex((c) => c.name === name);
    if (idx === -1) return "";
    const start = cols[idx].start;
    const end = idx + 1 < cols.length ? cols[idx + 1].start : rowLine.length;
    return rowLine.slice(start, end).trim();
  };

  const from = Number(readCol("From"));
  const to = Number(readCol("To"));
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
  return { from, to };
}

/**
 * Decodes a fixture's live DMX values (dimmer %, pan/tilt degrees, RGB color)
 * from raw Art-Net universe byte arrays, applying grandMA2 Patch Pan/Tilt offsets,
 * DMX invert, and swap so encoder readouts match the console.
 * `universeOffset` defaults to -1 (MA2 Patch 1-based Universe 1 -> Art-Net 0-based Universe 0).
 */
export function decodeFixtureDmx(
  fixture: Pick<
    RigFixture,
    | "dmxUniverse"
    | "dmxAddress"
    | "dmxChannels"
    | "panOffset"
    | "tiltOffset"
    | "panDmxInvert"
    | "tiltDmxInvert"
    | "panTiltSwap"
  >,
  universes: Map<number, Uint8Array>,
  universeOffset = -1,
): FixtureLiveDmx | null {
  const ch = fixture.dmxChannels;
  const startAddr = fixture.dmxAddress;
  if (!ch || !startAddr || startAddr < 1 || startAddr > 512) return null;

  const artnetUni = Math.max(0, (fixture.dmxUniverse ?? 1) + universeOffset);
  const data = universes.get(artnetUni);
  if (!data) return null;

  const readByte = (offset1Based: number): number | null => {
    const idx = startAddr - 1 + (offset1Based - 1);
    if (idx < 0 || idx >= data.length) return null;
    return data[idx];
  };

  const out: FixtureLiveDmx = {};

  if (ch.dim) {
    const v = readByte(ch.dim);
    if (v !== null) out.dim = Math.round(((v / 255) * 100) * 10) / 10;
  }

  let rawPanNorm: number | null = null;
  if (ch.pan) {
    const coarse = readByte(ch.pan);
    if (coarse !== null) {
      const fine = ch.panFine ? (readByte(ch.panFine) ?? 0) : 0;
      rawPanNorm = ch.panFine ? (coarse * 256 + fine) / 65535 : coarse / 255;
    }
  }

  let rawTiltNorm: number | null = null;
  if (ch.tilt) {
    const coarse = readByte(ch.tilt);
    if (coarse !== null) {
      const fine = ch.tiltFine ? (readByte(ch.tiltFine) ?? 0) : 0;
      rawTiltNorm = ch.tiltFine ? (coarse * 256 + fine) / 65535 : coarse / 255;
    }
  }

  if (fixture.panTiltSwap && rawPanNorm !== null && rawTiltNorm !== null) {
    const tmp = rawPanNorm;
    rawPanNorm = rawTiltNorm;
    rawTiltNorm = tmp;
  }

  if (rawPanNorm !== null) {
    const norm = fixture.panDmxInvert ? 1 - rawPanNorm : rawPanNorm;
    const minD = ch.panMinDeg ?? -270;
    const maxD = ch.panMaxDeg ?? 270;
    const deg = minD + norm * (maxD - minD) - (fixture.panOffset ?? 0);
    out.pan = Math.round(deg * 10) / 10;
  }

  if (rawTiltNorm !== null) {
    const norm = fixture.tiltDmxInvert ? 1 - rawTiltNorm : rawTiltNorm;
    const minD = ch.tiltMinDeg ?? -135;
    const maxD = ch.tiltMaxDeg ?? 135;
    const deg = minD + norm * (maxD - minD) - (fixture.tiltOffset ?? 0);
    out.tilt = Math.round(deg * 10) / 10;
  }

  if (ch.red && ch.green && ch.blue) {
    const r = readByte(ch.red);
    const g = readByte(ch.green);
    const b = readByte(ch.blue);
    if (r !== null && g !== null && b !== null) {
      out.color = `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
      // Virtual dimmer fallback for RGB-only fixtures without a physical DIM channel
      if (!ch.dim) {
        out.dim = Math.round(((Math.max(r, g, b) / 255) * 100) * 10) / 10;
      }
    }
  } else if (ch.cyan && ch.magenta && ch.yellow) {
    const c = readByte(ch.cyan);
    const m = readByte(ch.magenta);
    const y = readByte(ch.yellow);
    if (c !== null && m !== null && y !== null) {
      const r = 255 - c;
      const g = 255 - m;
      const b = 255 - y;
      out.color = `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
      if (!ch.dim) {
        out.dim = Math.round(((Math.max(r, g, b) / 255) * 100) * 10) / 10;
      }
    }
  }

  if (ch.attributes && ch.attributes.length > 0) {
    const attrs: Record<string, number> = {};
    for (const def of ch.attributes) {
      if (def.attr === "PAN") {
        if (typeof out.pan === "number") attrs.PAN = out.pan;
        continue;
      }
      if (def.attr === "TILT") {
        if (typeof out.tilt === "number") attrs.TILT = out.tilt;
        continue;
      }
      if (def.attr === "DIM") {
        if (typeof out.dim === "number") attrs.DIM = out.dim;
        continue;
      }
      const c = readByte(def.coarse);
      if (c === null) continue;
      const f = def.fine ? (readByte(def.fine) ?? 0) : 0;
      const norm = def.fine ? (c * 256 + f) / 65535 : c / 255;
      attrs[def.attr] = Math.round(norm * 1000) / 10;
    }
    if (Object.keys(attrs).length > 0) {
      out.attrs = attrs;
    }
  }

  return Object.keys(out).length > 0 ? out : null;
}
