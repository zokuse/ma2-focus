export interface RigFixture {
  id: number;
  name: string;
  x: number; // 0..100 percentage of stage width
  y: number; // 0..100 percentage of stage height
  color?: string;
}

export interface ShowLayoutDef {
  id: number;
  name: string;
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

export function createDefaultShowfileData(): ShowfileData {
  const backTruss: RigFixture[] = Array.from({ length: 8 }, (_, i) => ({
    id: 101 + i,
    name: `Beam Back ${i + 1}`,
    x: 15 + i * 10,
    y: 20,
    color: "#f59e0b",
  }));

  const midTruss: RigFixture[] = Array.from({ length: 6 }, (_, i) => ({
    id: 201 + i,
    name: `Beam Mid ${i + 1}`,
    x: 20 + i * 12,
    y: 44,
    color: "#38bdf8",
  }));

  const floorBeams: RigFixture[] = Array.from({ length: 6 }, (_, i) => ({
    id: 301 + i,
    name: `Floor ${i + 1}`,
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
 * Supports common MA2 outputs such as:
 * - `2.1 : Center Stage`
 * - `101 "Beam L1"`
 * - `1   All Beams`
 * - `Preset 2.4 "Drum Riser"`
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

    // Match optional prefix like "Preset 2.14", "Group 1001", "Fixture 101", "Layout 1"
    // or bare "2.14 ..." / "101 ..."
    const presetMatch =
      kind === "preset"
        ? line.match(
            /^(?:Preset\s+)?2\.(\d+)\s*[:|-]?\s*(.+)$/i,
          )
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
      // Strip trailing column metadata if separated by 2+ spaces or tabs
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
 * Parse grandMA2 exported XML (Layout XML, Preset XML, Group XML, Fixture XML).
 * Normalizes Layout subfixture X/Y coordinates into [6..94] stage percentages.
 */
export function parseMa2XmlExport(xmlText: string): {
  layoutName?: string;
  fixtures: RigFixture[];
  presets: Array<{ id: number; name: string }>;
  groups: Array<{ id: number; name: string }>;
} {
  const rawFixtures: Array<{ id: number; name: string; x: number; y: number }> =
    [];
  const presets: Array<{ id: number; name: string }> = [];
  const groups: Array<{ id: number; name: string }> = [];
  let layoutName: string | undefined;

  // Layout name: <LayoutData ... name="Main Rig"> or <Layout ... name="...">
  const layoutTag = xmlText.match(/<Layout(?:Data)?\b([^>]*)>/i);
  if (layoutTag) {
    const n = getAttr(layoutTag[1], "name");
    if (n) layoutName = n;
  }

  // Layout elements: <LayoutSubFix center_x="1.2" center_y="-0.8" ...> ... <SubFix ... fix_id="101" ... name="Beam 1"/>
  // Or combined tags / <LayoutCObject ...>
  const subFixRegex = /<LayoutSubFix\b([^>]*)>([\s\S]*?)<\/LayoutSubFix>/gi;
  let match: RegExpExecArray | null;
  while ((match = subFixRegex.exec(xmlText)) !== null) {
    const outerAttrs = match[1];
    const inner = match[2];
    const xRaw = Number(
      getAttr(outerAttrs, "center_x") ?? getAttr(outerAttrs, "x") ?? "0",
    );
    const yRaw = Number(
      getAttr(outerAttrs, "center_y") ?? getAttr(outerAttrs, "y") ?? "0",
    );
    const subTag = inner.match(/<SubFix\b([^>]*)>/i);
    const innerAttrs = subTag ? subTag[1] : outerAttrs;
    const fixId = Number(
      getAttr(innerAttrs, "fix_id") ??
        getAttr(innerAttrs, "cha_id") ??
        getAttr(outerAttrs, "fix_id") ??
        "0",
    );
    if (fixId > 0) {
      const name =
        getAttr(innerAttrs, "name") ??
        getAttr(outerAttrs, "name") ??
        `Fix ${fixId}`;
      rawFixtures.push({ id: fixId, name, x: xRaw, y: yRaw });
    }
  }

  // Fallback for <Fixture index="..." name="..." fix_id="..."> tags
  if (rawFixtures.length === 0) {
    const fixTagRegex = /<Fixture\b([^>]*)>/gi;
    let fIdx = 0;
    while ((match = fixTagRegex.exec(xmlText)) !== null) {
      const attrs = match[1];
      const fixId = Number(
        getAttr(attrs, "fix_id") ??
          getAttr(attrs, "fixture_id") ??
          getAttr(attrs, "index") ??
          "0",
      );
      if (fixId > 0) {
        const name = getAttr(attrs, "name") ?? `Fix ${fixId}`;
        const col = fIdx % 8;
        const row = Math.floor(fIdx / 8);
        rawFixtures.push({
          id: fixId,
          name,
          x: 12 + col * 10,
          y: 18 + row * 16,
        });
        fIdx += 1;
      }
    }
  }

  // Normalize Layout X/Y coords to 8..92 stage percentage
  const normalizedFixtures: RigFixture[] = [];
  if (rawFixtures.length > 0) {
    const xs = rawFixtures.map((f) => f.x);
    const ys = rawFixtures.map((f) => f.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;
    const seen = new Set<number>();

    for (const f of rawFixtures) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      const nx =
        rawFixtures.length === 1 ? 50 : 8 + ((f.x - minX) / spanX) * 84;
      // In MA2 Layout coordinates, +Y is often up; invert if negative coords appear
      const ny =
        rawFixtures.length === 1
          ? 50
          : 10 + ((maxY - f.y) / spanY) * 80;
      normalizedFixtures.push({
        id: f.id,
        name: f.name,
        x: Math.round(nx * 10) / 10,
        y: Math.round(ny * 10) / 10,
        color: "#f59e0b",
      });
    }
  }

  // Parse Preset tags: <Preset index="..." name="...">
  const presetTagRegex = /<Preset\b([^>]*)>/gi;
  while ((match = presetTagRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const idx = Number(
      getAttr(attrs, "index") ?? getAttr(attrs, "id") ?? "0",
    );
    const name = getAttr(attrs, "name");
    if (idx >= 0 && name) {
      presets.push({ id: idx + 1, name });
    }
  }

  // Parse Group tags: <Group index="..." name="...">
  const groupTagRegex = /<Group\b([^>]*)>/gi;
  while ((match = groupTagRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const idx = Number(
      getAttr(attrs, "index") ?? getAttr(attrs, "id") ?? "0",
    );
    const name = getAttr(attrs, "name");
    if (idx >= 0 && name) {
      groups.push({ id: idx + 1, name });
    }
  }

  return {
    layoutName,
    fixtures: normalizedFixtures,
    presets,
    groups,
  };
}
