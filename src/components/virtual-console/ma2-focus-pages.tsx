import { useRef, useState } from "react";
import { Ma2KeyButton, type Ma2PageId } from "@/components/virtual-console/ma2-widgets";
import type { Ma2ConsoleController } from "@/components/virtual-console/ma2-pages";
import {
  buildMa2FixtureSelectionCommand,
  computeLayoutTileBounds,
  type RigFixture,
  type ShowfileData,
} from "@/lib/showfile-store";
import type { StoreDialogActionMode } from "@/components/virtual-console/ma2-store-dialog";

interface Ma2LayoutViewPageProps {
  ctrl: Ma2ConsoleController;
  showfile: ShowfileData;
  selectedFixtureIds: number[];
  onSetSelectedFixtureIds: (ids: number[]) => void;
  onUpdateFixtures: (layoutId: number, nextFixtures: RigFixture[]) => void;
  onSyncFromTelnet: () => void;
  onImportXmlFile: (file: File) => void;
  isSyncing: boolean;
}

export function Ma2LayoutViewPage({
  ctrl,
  showfile,
  selectedFixtureIds,
  onSetSelectedFixtureIds,
  onUpdateFixtures,
  onSyncFromTelnet,
  onImportXmlFile,
  isSyncing,
}: Ma2LayoutViewPageProps) {
  const [activeLayoutIdx, setActiveLayoutIdx] = useState(0);
  const [multiSelect, setMultiSelect] = useState(false);
  const [editRigMode, setEditRigMode] = useState(false);
  const [layoutZoom, setLayoutZoom] = useState(1);
  const [addStartId, setAddStartId] = useState(401);
  const [addCount, setAddCount] = useState(6);
  const [addPrefix, setAddPrefix] = useState("Beam");
  const [marquee, setMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragFixtureIdRef = useRef<number | null>(null);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);

  const activeLayout =
    showfile.layouts[activeLayoutIdx] ?? showfile.layouts[0];
  const fixtures = activeLayout?.fixtures ?? [];
  const selectedSet = new Set(selectedFixtureIds);
  const tileBoundsMap = computeLayoutTileBounds(fixtures);

  const sendFixtureSelection = (nextIds: number[], labelPrefix = "Select") => {
    const unique = Array.from(new Set(nextIds)).sort((a, b) => a - b);
    onSetSelectedFixtureIds(unique);
    const cmd = buildMa2FixtureSelectionCommand(fixtures, unique);
    if (unique.length === 0) {
      ctrl.onImmediateCommand("Clear Selection", cmd);
      return;
    }
    ctrl.onImmediateCommand(
      `${labelPrefix} (${unique.length} Fix)`,
      cmd,
    );
  };

  const toStagePercent = (clientX: number, clientY: number) => {
    const el = canvasRef.current;
    if (!el) return { x: 50, y: 50 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(8, Math.min(92, ((clientY - rect.top) / rect.height) * 100));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };

  const handleAddFixtureRow = () => {
    if (!activeLayout) return;
    const count = Math.max(1, Math.min(32, addCount));
    const existingIds = new Set(fixtures.map((f) => f.id));
    const created: RigFixture[] = [];
    for (let i = 0; i < count; i++) {
      const id = addStartId + i;
      if (existingIds.has(id)) continue;
      created.push({
        id,
        name: `${addPrefix || "Fix"} ${i + 1}`,
        x: Math.round((12 + ((i + 0.5) / count) * 76) * 10) / 10,
        y: 55,
        color: "#22d3ee",
      });
    }
    if (created.length > 0) {
      onUpdateFixtures(activeLayout.id, [...fixtures, ...created]);
    }
  };

  return (
    <div className="flex h-full flex-col gap-1.5 md:gap-1">
      {/* Native Full-Width 11-Column Top Console Strip (matches bottom strip & Main UI) */}
      <div className="grid md:h-[9.5%] grid-cols-4 sm:grid-cols-6 lg:grid-cols-11 gap-1.5 md:gap-1">
        <div
          className={`grid gap-1 ${
            showfile.layouts.length > 1
              ? "col-span-2 grid-cols-2"
              : "col-span-1 grid-cols-1"
          }`}
        >
          {showfile.layouts.map((lay, idx) => (
            <Ma2KeyButton
              key={lay.id}
              label={lay.name === "1" ? "Layout 1" : lay.name}
              variant={idx === activeLayoutIdx ? "yellowTab" : "olive"}
              onPress={() => setActiveLayoutIdx(idx)}
              className="min-h-[46px] md:h-full"
            />
          ))}
        </div>

        <div
          className={`flex min-h-[46px] md:h-full items-center justify-center rounded-[5px] border border-[#9A6414]/60 bg-[#0b0b0b] px-2 text-center font-mono text-xs text-[#f59e0b] ${
            showfile.layouts.length > 1
              ? "col-span-2 sm:col-span-4 lg:col-span-2"
              : "col-span-3 sm:col-span-5 lg:col-span-3"
          }`}
        >
          <span className="truncate">
            {selectedFixtureIds.length > 0
              ? `${selectedFixtureIds.length} Sel: ${selectedFixtureIds
                  .slice(0, 3)
                  .map(
                    (id) =>
                      fixtures.find((f) => f.id === id)?.name ?? `#${id}`,
                  )
                  .join(", ")}${selectedFixtureIds.length > 3 ? "…" : ""}`
              : "Tap / Drag Box Select"}
          </span>
        </div>

        <Ma2KeyButton
          label="Zoom -"
          title="Zoom Out Layout"
          locked={layoutZoom <= 1}
          onPress={() =>
            setLayoutZoom((z) => Math.max(1, Math.round((z - 0.35) * 100) / 100))
          }
          className="min-h-[46px] md:h-full"
        />
        <Ma2KeyButton
          label={`${Math.round(layoutZoom * 100)}%`}
          title="Reset Zoom 100%"
          active={layoutZoom > 1}
          onPress={() => setLayoutZoom(1)}
          className="min-h-[46px] md:h-full"
        />
        <Ma2KeyButton
          label="Zoom +"
          title="Zoom In Layout"
          locked={layoutZoom >= 2.4}
          onPress={() =>
            setLayoutZoom((z) =>
              Math.min(2.4, Math.round((z + 0.35) * 100) / 100),
            )
          }
          className="min-h-[46px] md:h-full"
        />
        <Ma2KeyButton
          label="+ Multi"
          active={multiSelect}
          onPress={() => setMultiSelect((v) => !v)}
          className="min-h-[46px] md:h-full"
        />
        <Ma2KeyButton
          label={editRigMode ? "Done Edit" : "Edit Rig"}
          variant="blue"
          active={editRigMode}
          onPress={() => setEditRigMode((v) => !v)}
          className="min-h-[46px] md:h-full"
        />
        <Ma2KeyButton
          label={isSyncing ? "Sync..." : "Sync MA2"}
          variant="olive"
          active={isSyncing}
          locked={isSyncing}
          title="Ambil nama Fixture/Group/Preset dari grandMA2 lewat Telnet"
          onPress={onSyncFromTelnet}
          className="min-h-[46px] md:h-full"
        />

        <input
          ref={fileInputRef}
          type="file"
          accept=".xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportXmlFile(f);
            e.currentTarget.value = "";
          }}
        />
        <Ma2KeyButton
          label="Import XML"
          title="Import Layout / Preset XML hasil Export dari grandMA2"
          onPress={() => fileInputRef.current?.click()}
          className="min-h-[46px] md:h-full col-span-2 sm:col-span-1"
        />
      </div>

      {/* Edit Rig Bar */}
      {editRigMode ? (
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-[5px] border border-[#2563eb] bg-[#0a1c52]/40 p-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-1 font-semibold text-[#fde047]">
              Drag fixture di peta · Tambah:
            </span>
            <input
              type="number"
              aria-label="Start Fixture ID"
              value={addStartId}
              onChange={(e) => setAddStartId(Number(e.target.value) || 1)}
              className="h-9 w-16 rounded-[5px] border border-[#9A6414] bg-[#0b0b0b] px-2 font-mono text-xs text-[#f59e0b]"
            />
            <span className="text-[#f59e0b]">×</span>
            <input
              type="number"
              aria-label="Jumlah Fixture"
              value={addCount}
              onChange={(e) => setAddCount(Number(e.target.value) || 1)}
              className="h-9 w-14 rounded-[5px] border border-[#9A6414] bg-[#0b0b0b] px-2 font-mono text-xs text-[#f59e0b]"
            />
            <input
              type="text"
              aria-label="Prefix Nama"
              value={addPrefix}
              onChange={(e) => setAddPrefix(e.target.value)}
              placeholder="Nama"
              className="h-9 w-24 rounded-[5px] border border-[#9A6414] bg-[#0b0b0b] px-2 text-xs text-[#f59e0b]"
            />
            <Ma2KeyButton
              label="+ Tambah"
              variant="olive"
              onPress={handleAddFixtureRow}
              className="h-9 px-3"
            />
          </div>
          {selectedFixtureIds.length > 0 && activeLayout ? (
            <Ma2KeyButton
              label={`Hapus (${selectedFixtureIds.length})`}
              variant="red"
              onPress={() => {
                onUpdateFixtures(
                  activeLayout.id,
                  fixtures.filter((f) => !selectedSet.has(f.id)),
                );
                onSetSelectedFixtureIds([]);
              }}
              className="h-9 px-3"
            />
          ) : null}
        </div>
      ) : null}

      {/* Interactive 2D Stage Map */}
      <div className="relative min-h-[380px] md:min-h-0 flex-1 overflow-auto rounded-[5px] border border-[#9A6414] bg-[#050507]">
      <div
        ref={canvasRef}
        onPointerDown={(e) => {
          if (ctrl.locked) return;
          if ((e.target as HTMLElement).closest("[data-fixture-node]")) return;
          if (e.pointerType === "mouse" && e.button !== 0) return;
          const pt = toStagePercent(e.clientX, e.clientY);
          marqueeStartRef.current = pt;
          setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (dragFixtureIdRef.current !== null && editRigMode && activeLayout) {
            const pt = toStagePercent(e.clientX, e.clientY);
            onUpdateFixtures(
              activeLayout.id,
              fixtures.map((f) =>
                f.id === dragFixtureIdRef.current
                  ? { ...f, x: pt.x, y: pt.y }
                  : f,
              ),
            );
            return;
          }
          if (marqueeStartRef.current) {
            const pt = toStagePercent(e.clientX, e.clientY);
            setMarquee({
              x1: marqueeStartRef.current.x,
              y1: marqueeStartRef.current.y,
              x2: pt.x,
              y2: pt.y,
            });
          }
        }}
        onPointerUp={(e) => {
          if (dragFixtureIdRef.current !== null) {
            dragFixtureIdRef.current = null;
            return;
          }
          if (marqueeStartRef.current && marquee) {
            const minX = Math.min(marquee.x1, marquee.x2);
            const maxX = Math.max(marquee.x1, marquee.x2);
            const minY = Math.min(marquee.y1, marquee.y2);
            const maxY = Math.max(marquee.y1, marquee.y2);
            const isBox = maxX - minX > 2 || maxY - minY > 2;
            if (isBox) {
              const inside = fixtures
                .filter(
                  (f) => f.x >= minX && f.x <= maxX && f.y >= minY && f.y <= maxY,
                )
                .map((f) => f.id);
              const nextIds =
                multiSelect || e.shiftKey
                  ? [...selectedFixtureIds, ...inside]
                  : inside;
              sendFixtureSelection(nextIds, "Box Select");
            } else if (!multiSelect && !e.shiftKey && selectedFixtureIds.length > 0) {
              sendFixtureSelection([]);
            }
            marqueeStartRef.current = null;
            setMarquee(null);
          }
        }}
        style={{
          width: `${Math.round(layoutZoom * 100)}%`,
          height: `${Math.round(layoutZoom * 100)}%`,
        }}
        className="touch-none select-none relative min-h-[380px] min-w-[840px] md:min-w-0 md:min-h-[340px] bg-[#050507]"
      >
        {/* Stage Orientation Guides */}
        <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center text-[10px] tracking-[0.25em] text-neutral-500">
          UPSTAGE / BACK TRUSS
        </div>
        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px bg-neutral-900" />
        <div className="pointer-events-none absolute inset-y-6 left-1/2 w-px bg-neutral-900" />
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center text-[10px] tracking-[0.25em] text-neutral-500">
          DOWNSTAGE / AUDIENCE
        </div>

        {/* Marquee Box */}
        {marquee ? (
          <div
            className="pointer-events-none absolute border border-amber-400 bg-amber-400/15"
            style={{
              left: `${Math.min(marquee.x1, marquee.x2)}%`,
              top: `${Math.min(marquee.y1, marquee.y2)}%`,
              width: `${Math.abs(marquee.x2 - marquee.x1)}%`,
              height: `${Math.abs(marquee.y2 - marquee.y1)}%`,
            }}
          />
        ) : null}

        {/* Visual Fixture Nodes (auto-sized from neighbor spacing to prevent overlaps) */}
        {fixtures.map((fix) => {
          const isSelected = selectedSet.has(fix.id);
          const bounds = tileBoundsMap.get(fix.id) ?? {
            widthPct: 8,
            heightPct: 9,
          };
          return (
            <button
              key={fix.id}
              type="button"
              data-fixture-node={fix.id}
              onPointerDown={(e) => {
                if (ctrl.locked) return;
                e.stopPropagation();
                if (editRigMode) {
                  dragFixtureIdRef.current = fix.id;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                }
              }}
              onClick={(e) => {
                if (ctrl.locked || editRigMode) return;
                e.stopPropagation();
                if (multiSelect || e.shiftKey) {
                  const next = isSelected
                    ? selectedFixtureIds.filter((id) => id !== fix.id)
                    : [...selectedFixtureIds, fix.id];
                  sendFixtureSelection(next);
                } else {
                  sendFixtureSelection([fix.id]);
                }
              }}
              style={{
                left: `${fix.x}%`,
                top: `${fix.y}%`,
                width: `${bounds.widthPct}%`,
                height: `${bounds.heightPct}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-[5px] border px-1 py-0.5 transition-transform ${
                isSelected
                  ? "z-20 scale-[1.03] border-[#fde047] bg-[#573806] text-[#fde047] shadow-[0_0_12px_rgba(245,158,11,0.45)]"
                  : "z-10 border-[#9A6414] bg-[#0e0e0e] text-[#f59e0b] hover:bg-[#1a160c]"
              } ${editRigMode ? "cursor-move border-[#2563eb]" : "cursor-pointer"}`}
            >
              <span className="flex max-w-full items-center gap-1 truncate font-mono text-[clamp(8px,0.72vw,10px)] leading-none opacity-80">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full border ${
                    isSelected
                      ? "border-[#fde047] bg-[#facc15]"
                      : "border-[#9A6414] bg-[#9A6414]/40"
                  }`}
                />
                {fix.kind === "channel" ? `Ch ${fix.id}` : `#${fix.id}`}
              </span>
              <span className="w-full text-center text-[clamp(8.5px,0.88vw,13px)] font-bold leading-[1.08] line-clamp-2 break-words">
                {fix.name}
              </span>
            </button>
          );
        })}
      </div>
      </div>

      {/* Bottom Focus Quick Action Strip (11 equal buttons matching top bar) */}
      <div className="grid md:h-[9.5%] grid-cols-4 sm:grid-cols-6 lg:grid-cols-11 gap-1.5 md:gap-1">
        <Ma2KeyButton
          label="All"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() => sendFixtureSelection(fixtures.map((f) => f.id), "All")}
        />
        <Ma2KeyButton
          label="Odd"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() =>
            sendFixtureSelection(
              fixtures.filter((_, i) => i % 2 === 0).map((f) => f.id),
              "Odd",
            )
          }
        />
        <Ma2KeyButton
          label="Even"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() =>
            sendFixtureSelection(
              fixtures.filter((_, i) => i % 2 === 1).map((f) => f.id),
              "Even",
            )
          }
        />
        <Ma2KeyButton
          label="Clear"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() => {
            onSetSelectedFixtureIds([]);
            ctrl.onImmediateCommand("Clear", "ClearAll");
          }}
        />
        <Ma2KeyButton
          label="Highlt"
          active={ctrl.activeToggles["highlight"]}
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() =>
            ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")
          }
        />
        <Ma2KeyButton
          label="Full"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() => ctrl.onImmediateCommand("Full", "At Full")}
        />
        <Ma2KeyButton
          label="Prev"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() => ctrl.onImmediateCommand("Prev", "Previous")}
        />
        <Ma2KeyButton
          label="Set"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() => ctrl.onImmediateCommand("Set", "Set")}
        />
        <Ma2KeyButton
          label="Next"
          locked={ctrl.locked}
          className="min-h-[46px] md:h-full"
          onPress={() => ctrl.onImmediateCommand("Next", "Next")}
        />
        <Ma2KeyButton
          label="Pos Maker →"
          variant="olive"
          className="min-h-[46px] md:h-full col-span-2 lg:col-span-1"
          onPress={() => ctrl.onSelectPage("pos-maker")}
        />
        <Ma2KeyButton
          label="Presets →"
          variant="blue"
          className="min-h-[46px] md:h-full col-span-2 sm:col-span-1"
          onPress={() => ctrl.onSelectPage("pos-presets")}
        />
      </div>
    </div>
  );
}

interface Ma2PosPresetsPageProps {
  ctrl: Ma2ConsoleController;
  showfile: ShowfileData;
  selectedFixtureIds: number[];
  onOpenStoreDialog: (presetId: number, mode: StoreDialogActionMode) => void;
  onSyncFromTelnet: () => void;
  isSyncing: boolean;
  onSelectPage: (page: Ma2PageId) => void;
}

export function Ma2PosPresetsPage({
  ctrl,
  showfile,
  selectedFixtureIds,
  onOpenStoreDialog,
  onSyncFromTelnet,
  isSyncing,
  onSelectPage,
}: Ma2PosPresetsPageProps) {
  const [poolMode, setPoolMode] = useState<
    "recall" | StoreDialogActionMode
  >("recall");
  const [rangePage, setRangePage] = useState<0 | 1 | 2>(0);
  const [activePresetId, setActivePresetId] = useState<number | null>(null);

  const startIdx = rangePage * 40;
  const visiblePresets = showfile.positionPresets.slice(startIdx, startIdx + 40);

  return (
    <div className="flex h-full flex-col gap-1.5 md:gap-1">
      {/* Native Full-Width 11-Column Top Console Strip (matches Layout View & Main UI) */}
      <div className="grid md:h-[9.5%] grid-cols-4 sm:grid-cols-6 lg:grid-cols-11 gap-1.5 md:gap-1">
        {(
          [
            { id: "recall", label: "Recall", variant: "dark" },
            { id: "store", label: "Store", variant: "olive" },
            { id: "update", label: "Update", variant: "olive" },
            { id: "label", label: "Label", variant: "blue" },
            { id: "delete", label: "Delete", variant: "red" },
          ] as const
        ).map((m) => (
          <Ma2KeyButton
            key={m.id}
            label={m.label}
            variant={m.variant}
            active={poolMode === m.id}
            onPress={() => setPoolMode(m.id)}
            className="min-h-[46px] md:h-full"
          />
        ))}

        {([0, 1, 2] as const).map((p) => (
          <Ma2KeyButton
            key={p}
            label={`2.${p * 40 + 1}–${(p + 1) * 40}`}
            variant={rangePage === p ? "yellowTab" : "dark"}
            onPress={() => setRangePage(p)}
            className="min-h-[46px] md:h-full"
          />
        ))}

        <Ma2KeyButton
          label={isSyncing ? "Sync..." : "Sync MA2"}
          variant="olive"
          active={isSyncing}
          locked={isSyncing}
          onPress={onSyncFromTelnet}
          className="min-h-[46px] md:h-full"
        />
        <Ma2KeyButton
          label={`Layout (${selectedFixtureIds.length})`}
          onPress={() => onSelectPage("layout-view")}
          className="min-h-[46px] md:h-full"
        />
        <Ma2KeyButton
          label="Pos Maker →"
          variant="olive"
          onPress={() => onSelectPage("pos-maker")}
          className="min-h-[46px] md:h-full col-span-2 lg:col-span-1"
        />
      </div>

      {/* Mode Hint Banner when Store/Update/Label/Delete active */}
      {poolMode !== "recall" ? (
        <div className="rounded-[5px] border border-[#f59e0b] bg-[#2a1d04] px-3 py-1.5 text-xs text-[#fde047]">
          {poolMode === "store"
            ? "Mode STORE aktif — Ketuk slot preset di bawah untuk menyimpan posisi (slot terisi memunculkan Overwrite / Merge / Remove)."
            : poolMode === "update"
              ? "Mode UPDATE aktif — Ketuk preset posisi yang ingin diperbarui."
              : poolMode === "label"
                ? "Mode LABEL aktif — Ketuk preset untuk mengganti namanya."
                : "Mode DELETE aktif — Ketuk preset yang ingin dihapus."}
        </div>
      ) : null}

      {/* Native MA2 Position Pool Grid */}
      <div className="grid flex-1 grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 md:grid-rows-5 gap-1.5 md:gap-1">
        {visiblePresets.map((preset) => {
          const isActive = activePresetId === preset.id;
          const displayName = preset.occupied
            ? preset.name
            : preset.name || "Empty";
          const subText = `2.${String(preset.id).padStart(2, "0")}${
            preset.occupied && preset.mode ? ` · ${preset.mode[0]}` : ""
          }`;
          return (
            <Ma2KeyButton
              key={preset.id}
              label={displayName}
              subLabel={subText}
              variant={preset.occupied ? "olive" : "dark"}
              active={isActive}
              locked={ctrl.locked}
              onPress={() => {
                if (poolMode === "recall") {
                  setActivePresetId(preset.id);
                  ctrl.onImmediateCommand(
                    `Pos 2.${preset.id} (${displayName})`,
                    `At Preset 2.${preset.id}`,
                  );
                } else {
                  onOpenStoreDialog(preset.id, poolMode);
                  setPoolMode("recall");
                }
              }}
              className={`min-h-[56px] md:min-h-0 ${
                !preset.occupied
                  ? "border-[#9A6414]/45 text-[#9A6414]/70"
                  : ""
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
