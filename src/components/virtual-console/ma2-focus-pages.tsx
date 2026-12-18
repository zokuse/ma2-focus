import { useRef, useState } from "react";
import {
  Crosshair,
  FolderUp,
  Grid,
  Move,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Ma2KeyButton, type Ma2PageId } from "@/components/virtual-console/ma2-widgets";
import type { Ma2ConsoleController } from "@/components/virtual-console/ma2-pages";
import {
  buildMa2FixtureSelectionCommand,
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
    <div className="flex h-full flex-col gap-2">
      {/* Touch-friendly Top Layout & Sync Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#9A6414]/60 bg-[#08080a] p-2">
        <div className="flex flex-wrap items-center gap-2">
          {showfile.layouts.map((lay, idx) => (
            <button
              key={lay.id}
              type="button"
              onClick={() => setActiveLayoutIdx(idx)}
              className={`min-h-[38px] rounded-md border px-3 text-xs font-semibold ${
                idx === activeLayoutIdx
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:text-white"
              }`}
            >
              {lay.name}
            </button>
          ))}
          <span className="font-mono text-xs font-medium text-amber-300">
            {selectedFixtureIds.length > 0
              ? `${selectedFixtureIds.length} terpilih (${selectedFixtureIds
                  .slice(0, 3)
                  .map(
                    (id) =>
                      fixtures.find((f) => f.id === id)?.name ?? `#${id}`,
                  )
                  .join(", ")}${selectedFixtureIds.length > 3 ? "…" : ""})`
              : "Tap / drag kotak pilih fixture"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-md border border-neutral-700 bg-neutral-900">
            <button
              type="button"
              onClick={() =>
                setLayoutZoom((z) => Math.max(1, Math.round((z - 0.35) * 100) / 100))
              }
              title="Zoom Out Layout"
              aria-label="Zoom Out"
              className="inline-flex min-h-[38px] min-w-[36px] items-center justify-center text-neutral-300 hover:text-white disabled:opacity-40"
              disabled={layoutZoom <= 1}
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayoutZoom(1)}
              title="Reset Zoom 100%"
              className="min-h-[38px] px-1.5 font-mono text-[11px] font-semibold text-neutral-300 hover:text-white"
            >
              {Math.round(layoutZoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() =>
                setLayoutZoom((z) =>
                  Math.min(2.4, Math.round((z + 0.35) * 100) / 100),
                )
              }
              title="Zoom In Layout"
              aria-label="Zoom In"
              className="inline-flex min-h-[38px] min-w-[36px] items-center justify-center text-neutral-300 hover:text-white disabled:opacity-40"
              disabled={layoutZoom >= 2.4}
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMultiSelect((v) => !v)}
            className={`min-h-[38px] rounded-md border px-3 text-xs font-semibold ${
              multiSelect
                ? "border-amber-400 bg-amber-500/25 text-amber-200"
                : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:text-white"
            }`}
          >
            + Multi
          </button>

          <button
            type="button"
            onClick={() => setEditRigMode((v) => !v)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3 text-xs font-semibold ${
              editRigMode
                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:text-white"
            }`}
          >
            <Move className="size-3.5" />
            {editRigMode ? "Selesai Edit" : "Edit Rig"}
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={onSyncFromTelnet}
            title="Ambil nama Fixture/Group/Preset dari grandMA2 lewat Telnet"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-950/40 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Sync..." : "Sync MA2"}
          </button>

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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import Layout / Preset XML hasil Export dari grandMA2"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-neutral-200 hover:bg-neutral-800"
          >
            <FolderUp className="size-3.5" />
            Import XML
          </button>
        </div>
      </div>

      {/* Edit Rig Add Bar */}
      {editRigMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/40 bg-cyan-950/25 p-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-cyan-200">
              Drag titik fixture di peta.
            </span>
            <span className="text-neutral-400">Tambah baris:</span>
            <input
              type="number"
              aria-label="Start Fixture ID"
              value={addStartId}
              onChange={(e) => setAddStartId(Number(e.target.value) || 1)}
              className="h-9 w-16 rounded border border-neutral-700 bg-black px-2 font-mono text-xs text-white"
            />
            <span className="text-neutral-400">×</span>
            <input
              type="number"
              aria-label="Jumlah Fixture"
              value={addCount}
              onChange={(e) => setAddCount(Number(e.target.value) || 1)}
              className="h-9 w-14 rounded border border-neutral-700 bg-black px-2 font-mono text-xs text-white"
            />
            <input
              type="text"
              aria-label="Prefix Nama"
              value={addPrefix}
              onChange={(e) => setAddPrefix(e.target.value)}
              placeholder="Nama"
              className="h-9 w-24 rounded border border-neutral-700 bg-black px-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleAddFixtureRow}
              className="inline-flex h-9 items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-500/20 px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30"
            >
              <Plus className="size-4" />
              Tambah
            </button>
          </div>
          {selectedFixtureIds.length > 0 && activeLayout ? (
            <button
              type="button"
              onClick={() => {
                onUpdateFixtures(
                  activeLayout.id,
                  fixtures.filter((f) => !selectedSet.has(f.id)),
                );
                onSetSelectedFixtureIds([]);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-500/50 bg-red-950/50 px-3 text-xs font-semibold text-red-200 hover:bg-red-900/60"
            >
              <Trash2 className="size-4" />
              Hapus ({selectedFixtureIds.length})
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Interactive 2D Stage Map (zoomable & pannable so 54+ fixture names stay readable) */}
      <div className="relative min-h-[380px] md:min-h-0 flex-1 overflow-auto rounded-lg border border-[#9A6414] bg-[#050507]">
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

        {/* Visual Fixture Nodes (touch-sized) */}
        {fixtures.map((fix) => {
          const isSelected = selectedSet.has(fix.id);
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
              style={{ left: `${fix.x}%`, top: `${fix.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 min-w-[72px] sm:min-w-[84px] max-w-[118px] min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-1 transition-transform ${
                isSelected
                  ? "z-20 scale-105 border-[#fde047] bg-[#facc15]/25 text-[#fde047] shadow-[0_0_14px_rgba(250,204,21,0.5)]"
                  : "z-10 border-[#9A6414]/85 bg-[#0c0c10]/95 text-neutral-100 hover:border-amber-400"
              } ${editRigMode ? "cursor-move border-cyan-400/80" : "cursor-pointer"}`}
            >
              <span className="flex items-center gap-1 font-mono text-[9px] sm:text-[10px] leading-none text-neutral-400">
                <span
                  className={`h-2 w-2 rounded-full border ${
                    isSelected
                      ? "border-white bg-[#facc15]"
                      : "border-amber-400/80 bg-amber-500/40"
                  }`}
                />
                {fix.kind === "channel" ? `Ch ${fix.id}` : `#${fix.id}`}
              </span>
              <span className="w-full text-center text-xs sm:text-sm font-bold leading-tight line-clamp-2 break-words">
                {fix.name}
              </span>
            </button>
          );
        })}
      </div>
      </div>

      {/* Bottom Focus Quick Action Strip (wraps comfortably on HP/iPad) */}
      <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-11 gap-1.5">
        <Ma2KeyButton
          label="All"
          locked={ctrl.locked}
          className="min-h-[44px]"
          onPress={() => sendFixtureSelection(fixtures.map((f) => f.id), "All")}
        />
        <Ma2KeyButton
          label="Odd"
          locked={ctrl.locked}
          className="min-h-[44px]"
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
          className="min-h-[44px]"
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
          className="min-h-[44px]"
          onPress={() => {
            onSetSelectedFixtureIds([]);
            ctrl.onImmediateCommand("Clear", "ClearAll");
          }}
        />
        <Ma2KeyButton
          label="Highlt"
          active={ctrl.activeToggles["highlight"]}
          locked={ctrl.locked}
          className="min-h-[44px]"
          onPress={() =>
            ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")
          }
        />
        <Ma2KeyButton
          label="Full"
          locked={ctrl.locked}
          className="min-h-[44px]"
          onPress={() => ctrl.onImmediateCommand("Full", "At Full")}
        />
        <Ma2KeyButton
          label="Prev"
          locked={ctrl.locked}
          className="min-h-[44px]"
          onPress={() => ctrl.onImmediateCommand("Prev", "Previous")}
        />
        <Ma2KeyButton
          label="Set"
          locked={ctrl.locked}
          className="min-h-[44px]"
          onPress={() => ctrl.onImmediateCommand("Set", "Set")}
        />
        <Ma2KeyButton
          label="Next"
          locked={ctrl.locked}
          className="min-h-[44px]"
          onPress={() => ctrl.onImmediateCommand("Next", "Next")}
        />
        <Ma2KeyButton
          label="Pos Maker →"
          variant="olive"
          className="min-h-[44px] col-span-2 lg:col-span-1"
          onPress={() => ctrl.onSelectPage("pos-maker")}
        />
        <Ma2KeyButton
          label="Presets →"
          variant="blue"
          className="min-h-[44px] col-span-2 sm:col-span-1"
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
    <div className="flex h-full flex-col gap-2">
      {/* Touch-friendly Pool Action Mode & Range Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#9A6414]/60 bg-[#08080a] p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-bold text-[#f59e0b]">
            POSITION POOL
          </span>
          {(
            [
              { id: "recall", label: "Recall", activeCls: "border-amber-400 bg-amber-500/20 text-amber-200" },
              { id: "store", label: "Store", activeCls: "border-emerald-400 bg-emerald-500/25 text-emerald-200" },
              { id: "update", label: "Update", activeCls: "border-cyan-400 bg-cyan-500/20 text-cyan-200" },
              { id: "label", label: "Label", activeCls: "border-purple-400 bg-purple-500/20 text-purple-200" },
              { id: "delete", label: "Delete", activeCls: "border-red-400 bg-red-900/50 text-red-200" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setPoolMode(m.id)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3 text-xs font-semibold ${
                poolMode === m.id
                  ? m.activeCls
                  : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:text-white"
              }`}
            >
              {m.id === "label" ? <Pencil className="size-3.5" /> : null}
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([0, 1, 2] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setRangePage(p)}
              className={`min-h-[38px] rounded-md border px-2.5 font-mono text-xs font-semibold ${
                rangePage === p
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:text-white"
              }`}
            >
              2.{p * 40 + 1}–{(p + 1) * 40}
            </button>
          ))}

          <button
            type="button"
            disabled={isSyncing}
            onClick={onSyncFromTelnet}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-950/40 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/50"
          >
            <RefreshCw className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            Sync MA2
          </button>

          <button
            type="button"
            onClick={() => onSelectPage("layout-view")}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-neutral-200 hover:text-white"
          >
            <Grid className="size-3.5" />
            Layout ({selectedFixtureIds.length})
          </button>
          <button
            type="button"
            onClick={() => onSelectPage("pos-maker")}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-amber-200 hover:bg-neutral-800"
          >
            <Crosshair className="size-3.5" />
            Pos Maker
          </button>
        </div>
      </div>

      {/* Mode Hint Banner when Store/Update/Delete active */}
      {poolMode !== "recall" ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
          {poolMode === "store"
            ? "Mode STORE aktif — Ketuk slot preset di bawah untuk menyimpan posisi (slot terisi akan memunculkan popup Overwrite / Merge / Remove)."
            : poolMode === "update"
              ? "Mode UPDATE aktif — Ketuk preset posisi yang ingin diperbarui."
              : poolMode === "label"
                ? "Mode LABEL aktif — Ketuk preset untuk mengganti namanya."
                : "Mode DELETE aktif — Ketuk preset yang ingin dihapus."}
        </div>
      ) : null}

      {/* Responsive Preset Pool Grid: 3 cols on HP, 5 cols on iPad portrait, 8 cols on iPad landscape/desktop */}
      <div className="grid flex-1 grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-1.5">
        {visiblePresets.map((preset) => {
          const isActive = activePresetId === preset.id;
          const displayName = preset.occupied
            ? preset.name
            : preset.name || "Empty";
          return (
            <Ma2KeyButton
              key={preset.id}
              label={displayName}
              subLabel={`2.${String(preset.id).padStart(2, "0")}${preset.mode ? ` · ${preset.mode[0]}` : ""}`}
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
              className={`relative min-h-[64px] md:min-h-0 justify-between p-2 ${
                !preset.occupied ? "opacity-55 hover:opacity-95" : ""
              }`}
            >
              <div className="flex w-full items-center justify-between text-[10px] leading-none">
                <span className="font-mono font-semibold text-amber-300/90">
                  2.{String(preset.id).padStart(2, "0")}
                </span>
                {preset.occupied ? (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                    {preset.mode ? preset.mode[0] : "S"}
                  </span>
                ) : null}
              </div>
              <span
                className={`line-clamp-2 text-center text-xs sm:text-[13px] font-semibold leading-tight ${
                  preset.occupied ? "" : "text-neutral-500"
                }`}
              >
                {displayName}
              </span>
              <span className="h-0.5 w-full rounded-full bg-amber-500/30" />
            </Ma2KeyButton>
          );
        })}
      </div>
    </div>
  );
}
