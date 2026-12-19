export interface RigFixture {
  id: number;
  kind?: "fixture" | "channel";
  name: string;
  layer?: string;
  fixtureType?: string;
  x: number; // 0..100 percentage of stage width
  y: number; // 0..100 percentage of stage height
  color?: string;
}

export interface UniformLayoutStage {
  widthPx: number;
  heightPx: number;
  tilePx: number;
}

/**
 * Compute uniform square fixture tile size and minimum stage dimensions so
 * every fixture renders as an identical square at its exact grandMA2 (x%, y%)
 * position without overlapping adjacent fixtures.
 */
export function computeUniformLayoutStage(
  fixtures: Pick<RigFixture, "id" | "x" | "y">[],
  baseTilePx = 56,
  minGapPx = 6,
  aspectRatio?: number,
): UniformLayoutStage {
  const safeAspect =
    aspectRatio && Number.isFinite(aspectRatio)
      ? Math.max(0.55, Math.min(2.8, aspectRatio))
      : null;

  let heightPx = 520;
  // Usable canvas spans are 90% width (5..95) and 84% height (8..92)
  let widthPx = safeAspect
    ? Math.max(920, Math.min(2200, Math.round((heightPx * 0.84 * safeAspect) / 0.9)))
    : 960;
  if (safeAspect && widthPx < 920) {
    widthPx = 920;
  }

  const tilePx = baseTilePx;
  const minCenterDist = tilePx + minGapPx;

  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 0; i < fixtures.length; i++) {
      const a = fixtures[i];
      for (let j = i + 1; j < fixtures.length; j++) {
        const b = fixtures[j];
        const dxPct = Math.abs(a.x - b.x);
        const dyPct = Math.abs(a.y - b.y);
        const dxPx = (dxPct / 100) * widthPx;
        const dyPx = (dyPct / 100) * heightPx;

        if (dxPx < minCenterDist && dyPx < minCenterDist) {
          if (dxPct >= dyPct && dxPct > 0.25) {
            const neededW = Math.min(2200, Math.ceil((minCenterDist * 100) / dxPct));
            if (neededW > widthPx) {
              if (safeAspect) {
                const ratio = neededW / widthPx;
                heightPx = Math.min(1600, Math.ceil(heightPx * ratio));
              }
              widthPx = neededW;
              changed = true;
            }
          } else if (dyPct > 0.25) {
            const neededH = Math.min(1600, Math.ceil((minCenterDist * 100) / dyPct));
            if (neededH > heightPx) {
              if (safeAspect) {
                const ratio = neededH / heightPx;
                widthPx = Math.min(2200, Math.ceil(widthPx * ratio));
              }
              heightPx = neededH;
              changed = true;
            }
          }
        }
      }
    }
    if (!changed) break;
  }

  return { widthPx, heightPx, tilePx };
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
 * (in grandMA2 CLI, `Fixture X` automatically replaces the previous selection,
 * and chaining commands with `;` causes syntax errors over Telnet).
 */
export function buildMa2FixtureSelectionCommand(
  fixtures: Pick<RigFixture, "id" | "kind">[],
  selectedIds: number[],
): string {
  const unique = Array.from(new Set(selectedIds))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (unique.length === 0) return "ClearSelection";

  const kindById = new Map<number, "fixture" | "channel">();
  for (const f of fixtures) {
    if (!kindById.has(f.id)) {
      kindById.set(f.id, f.kind ?? "fixture");
    }
  }

  const fixtureIds: number[] = [];
  const channelIds: number[] = [];
  for (const id of unique) {
    if (kindById.get(id) === "channel") {
      channelIds.push(id);
    } else {
      fixtureIds.push(id);
    }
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

export interface ShowLayoutDef {
  id: number;
  name: string;
  aspectRatio?: number;
  fixtures: RigFixture[];
}

export interface ShowPresetItem {
  id: number; // e.g. 1..120 for Preset 2.<id>
  name: string;
  occupied: boolean;
  mode?: "Selective" | "Global" | "Universal";
}

export interface ShowGroupItem {
  id: number;
  name: string;
}

export interface ShowfileData {
  source: "default" | "telnet" | "xml" | "manual";
  syncedAt: string | null;
  layouts: ShowLayoutDef[];
  groups: ShowGroupItem[];
  positionPresets: ShowPresetItem[];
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

function getAttr(attrs: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i");
  const m = attrs.match(re);
  return m ? m[1] : null;
}

/**
 * Parse grandMA2 exported XML:
 * - Layout XML (`Export Layout 1 "..."`) with `<LayoutSubFix center_x="..." center_y="..."><Subfixture fix_id="..."/>`
 * - Patch XML (`Export 1 Thru 256 "..."` inside `CD Layers`) with `<Layer name="..."><Fixture fixture_id="..." name="...">`
 * - Preset XML (`Export Preset 2.1 Thru 2.120 "..."`) with `<Preset index="..." name="...">`
 * - Group XML (`Export Group 1 Thru 200 "..."`) with `<Group index="..." name="...">`
 */
export function parseMa2XmlExport(xmlText: string): {
  layoutName?: string;
  aspectRatio?: number;
  fixtures: RigFixture[];
  patchNames: Map<number, { name: string; kind: "fixture" | "channel"; layer?: string; fixtureType?: string }>;
  presets: Array<{ id: number; name: string }>;
  groups: Array<{ id: number; name: string }>;
} {
  const rawLayoutFixtures: Array<{
    id: number;
    kind: "fixture" | "channel";
    name: string;
    x: number;
    y: number;
  }> = [];
  const patchNames = new Map<
    number,
    { name: string; kind: "fixture" | "channel"; layer?: string; fixtureType?: string }
  >();
  const presets: Array<{ id: number; name: string }> = [];
  const groups: Array<{ id: number; name: string }> = [];
  let layoutName: string | undefined;

  const layoutTag = xmlText.match(/<Layout(?:Data)?\b([^>]*)>/i);
  if (layoutTag) {
    const n = getAttr(layoutTag[1], "name");
    if (n) layoutName = n;
  }

  // 1. Parse Patch Layers (<Layer name="..."><Fixture fixture_id="..." name="...">...)
  const layerRegex = /<Layer\b([^>]*)>([\s\S]*?)<\/Layer>/gi;
  let match: RegExpExecArray | null;
  while ((match = layerRegex.exec(xmlText)) !== null) {
    const layerName = getAttr(match[1], "name") ?? undefined;
    const layerBody = match[2];
    const fixRegex = /<Fixture\b([^>]*)>([\s\S]*?)(?:<\/Fixture>|(?=<Fixture\b)|$)/gi;
    let fMatch: RegExpExecArray | null;
    while ((fMatch = fixRegex.exec(layerBody)) !== null) {
      const attrs = fMatch[1];
      const inner = fMatch[2];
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
        const typeMatch = inner.match(/<FixtureType\b([^>]*)>/i);
        let fixtureType = typeMatch
          ? getAttr(typeMatch[1], "name") ?? undefined
          : undefined;
        if (fixtureType && /^\d+\s+(.*)/.test(fixtureType)) {
          fixtureType = fixtureType.match(/^\d+\s+(.*)/)?.[1];
        }
        patchNames.set(fixId, { name, kind, layer: layerName, fixtureType });
      }
    }
  }

  // Standalone <Fixture fixture_id="..." name="..."> outside <Layer>
  if (patchNames.size === 0) {
    const fixTagRegex = /<Fixture\b([^>]*)>/gi;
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
        patchNames.set(fixId, { name, kind });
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
      const patchMeta = patchNames.get(fixId);
      const kind = patchMeta?.kind ?? subKind;
      const name =
        patchMeta?.name ??
        getAttr(innerAttrs, "name") ??
        getAttr(outerAttrs, "name") ??
        `${kind === "channel" ? "Ch" : "Fix"} ${fixId}`;
      rawLayoutFixtures.push({ id: fixId, kind, name, x: xRaw, y: yRaw });
    }
  }

  // Fallback: if Patch XML was imported directly without Layout XML, create grid from Patch
  if (rawLayoutFixtures.length === 0 && patchNames.size > 0) {
    let idx = 0;
    for (const [fixId, meta] of Array.from(patchNames.entries()).sort(
      (a, b) => a[0] - b[0],
    )) {
      const col = idx % 8;
      const row = Math.floor(idx / 8);
      rawLayoutFixtures.push({
        id: fixId,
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
  let aspectRatio: number | undefined;
  if (rawLayoutFixtures.length > 0) {
    const xs = rawLayoutFixtures.map((f) => f.x);
    const ys = rawLayoutFixtures.map((f) => f.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    if (spanX > 0.001 && spanY > 0.001) {
      aspectRatio = Math.round((spanX / spanY) * 1000) / 1000;
    }
    const seen = new Set<string>();

    for (const f of rawLayoutFixtures) {
      const dedupeKey = `${f.kind}:${f.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const patchMeta = patchNames.get(f.id);
      const nx = spanX <= 0.001 ? 50 : 5 + ((f.x - minX) / spanX) * 90;
      const ny = spanY <= 0.001 ? 50 : 8 + ((maxY - f.y) / spanY) * 84;
      normalizedFixtures.push({
        id: f.id,
        kind: patchMeta?.kind ?? f.kind,
        name: patchMeta?.name ?? f.name,
        layer: patchMeta?.layer,
        fixtureType: patchMeta?.fixtureType,
        x: Math.round(nx * 10) / 10,
        y: Math.round(ny * 10) / 10,
        color: "#f59e0b",
      });
    }
  }

  // 3. Parse Preset tags: <Preset index="..." name="...">
  const presetTagRegex = /<Preset\b([^>]*)>/gi;
  while ((match = presetTagRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const idx = Number(getAttr(attrs, "index") ?? getAttr(attrs, "id") ?? "-1");
    const name = getAttr(attrs, "name");
    if (idx >= 0) {
      presets.push({ id: idx + 1, name: name?.trim() || `Pos ${idx + 1}` });
    }
  }

  // 4. Parse Group tags: <Group index="..." name="...">
  const groupTagRegex = /<Group\b([^>]*)>/gi;
  while ((match = groupTagRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const idx = Number(getAttr(attrs, "index") ?? getAttr(attrs, "id") ?? "-1");
    const name = getAttr(attrs, "name");
    if (idx >= 0) {
      groups.push({ id: idx + 1, name: name?.trim() || `Group ${idx + 1}` });
    }
  }

  return {
    layoutName,
    aspectRatio,
    fixtures: normalizedFixtures,
    patchNames,
    presets,
    groups,
  };
}
