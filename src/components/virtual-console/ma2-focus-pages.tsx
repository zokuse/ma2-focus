import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Ma2KeyButton, type Ma2PageId } from "@/components/virtual-console/ma2-widgets";
import {
  useIsPhoneLandscape,
  useIsPhonePortrait,
  type Ma2ConsoleController,
} from "@/components/virtual-console/ma2-pages";
import {
  buildMa2FixtureSelectionCommand,
  getFixtureKey,
  type ShowfileData,
} from "@/lib/showfile-store";
import type { StoreDialogActionMode } from "@/components/virtual-console/ma2-store-dialog";

interface Ma2LayoutViewPageProps {
  ctrl: Ma2ConsoleController;
  showfile: ShowfileData;
  selectedFixtureKeys: string[];
  onSetSelectedFixtureKeys: (keys: string[]) => void;
  onSyncFromTelnet: () => void;
  isSyncing: boolean;
}

export function Ma2LayoutViewPage({
  ctrl,
  showfile,
  selectedFixtureKeys,
  onSetSelectedFixtureKeys,
  onSyncFromTelnet,
  isSyncing,
}: Ma2LayoutViewPageProps) {
  const [activeLayoutIdx, setActiveLayoutIdx] = useState(0);
  const [layoutZoom, setLayoutZoom] = useState(1);
  const isPhonePortrait = useIsPhonePortrait();
  const isPhoneLandscape = useIsPhoneLandscape();
  const isCompactPortrait = isPhonePortrait && !isPhoneLandscape;
  const [marquee, setMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Measure synchronously before paint so Layout View never flashes at a dummy 960x480 size.
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setViewportSize((prev) =>
          prev && prev.width === w && prev.height === h
            ? prev
            : { width: w, height: h },
        );
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const safeLayoutIdx = Math.min(
    activeLayoutIdx,
    Math.max(0, showfile.layouts.length - 1),
  );
  const activeLayout = showfile.layouts[safeLayoutIdx] ?? showfile.layouts[0];
  const layoutAspectRatio = activeLayout?.aspectRatio;
  const fixtures = useMemo(() => activeLayout?.fixtures ?? [], [activeLayout]);
  const selectedSet = useMemo(
    () => new Set(selectedFixtureKeys),
    [selectedFixtureKeys],
  );
  const programmerActiveSet = useMemo(
    () => new Set(ctrl.programmerActiveKeys ?? []),
    [ctrl.programmerActiveKeys],
  );

  // Auto Zoom-to-Fit: fill the viewport cleanly with tight, even tile spacing
  // and exact half-tile edge safety so nothing clips and no scrollbar appears at Fit (1x).
  const fittedStage = useMemo(() => {
    if (!viewportSize) {
      return { widthPx: 0, heightPx: 0, tilePx: 0 };
    }
    const padX = isPhoneLandscape || isCompactPortrait ? 6 : 12;
    const padY = isPhoneLandscape || isCompactPortrait ? 6 : 10;
    const availW = Math.max(120, viewportSize.width - padX * 2);
    const availH = Math.max(100, viewportSize.height - padY * 2);

    const rawAspect =
      layoutAspectRatio && Number.isFinite(layoutAspectRatio)
        ? Math.max(0.6, Math.min(3.2, layoutAspectRatio))
        : 16 / 9;

    // Fit target aspect ratio across the full available viewport
    let widthPx = availW;
    let heightPx = widthPx / rawAspect;
    if (heightPx > availH) {
      heightPx = availH;
      widthPx = heightPx * rawAspect;
    }

    const estimateTile = (boxW: number, boxH: number) => {
      if (fixtures.length <= 1) return 60;
      let maxAllowed = 68;
      for (let i = 0; i < fixtures.length; i++) {
        const a = fixtures[i];
        for (let j = i + 1; j < fixtures.length; j++) {
          const b = fixtures[j];
          const dxPx = (Math.abs(a.x - b.x) / 100) * boxW;
          const dyPx = (Math.abs(a.y - b.y) / 100) * boxH;
          const sep = Math.max(dxPx, dyPx);
          if (sep > 2) {
            // Leave comfortable breathing room (~14% gap) so tiles never crowd on 360px phones.
            maxAllowed = Math.min(maxAllowed, sep / 1.14);
          }
        }
      }
      return Math.max(14, Math.min(68, Math.floor(maxAllowed)));
    };

    const tilePx = estimateTile(widthPx, heightPx);
    return {
      widthPx: Math.floor(widthPx),
      heightPx: Math.floor(heightPx),
      tilePx,
    };
  }, [
    layoutAspectRatio,
    fixtures,
    viewportSize,
    isPhoneLandscape,
    isCompactPortrait,
  ]);

  const isFitZoom = layoutZoom <= 1.001;
  const stageW = Math.round(fittedStage.widthPx * layoutZoom);
  const stageH = Math.round(fittedStage.heightPx * layoutZoom);
  const tilePx = Math.max(14, Math.round(fittedStage.tilePx * layoutZoom));

  // Preserve exact user tap order (never .sort() alphabetically, which breaks Next/Prev & fan order).
  const sendFixtureSelection = (nextKeys: string[], labelPrefix = "Select") => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const k of nextKeys) {
      if (!seen.has(k)) {
        seen.add(k);
        ordered.push(k);
      }
    }
    onSetSelectedFixtureKeys(ordered);
    const cmd = buildMa2FixtureSelectionCommand(fixtures, ordered);
    if (ordered.length === 0) {
      ctrl.onImmediateCommand("Clear Selection", cmd);
      return;
    }
    ctrl.onImmediateCommand(
      `${labelPrefix} (${ordered.length} Fix)`,
      cmd,
    );
  };

  const toViewportPoint = (clientX: number, clientY: number) => {
    const el = viewportRef.current;
    if (!el) return { x: clientX, y: clientY };
    const rect = el.getBoundingClientRect();
    const x = Math.max(rect.left, Math.min(rect.right, clientX));
    const y = Math.max(rect.top, Math.min(rect.bottom, clientY));
    return { x, y };
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 md:gap-1 overflow-hidden">
      {/* Native Full-Width Top Console Strip */}
      {isCompactPortrait ? (
        <div className="space-y-1.5 shrink-0">
          <div
            className={`grid gap-1 ${
              showfile.layouts.length > 1
                ? "grid-flow-col auto-cols-fr"
                : "grid-cols-1"
            }`}
          >
            {showfile.layouts.map((lay, idx) => (
              <Ma2KeyButton
                key={lay.id}
                label={lay.name === String(lay.id) ? `Layout ${lay.id}` : lay.name}
                variant={idx === safeLayoutIdx ? "yellowTab" : "olive"}
                onPress={() => {
                  setActiveLayoutIdx(idx);
                  setLayoutZoom(1);
                }}
                className="min-h-[38px]"
              />
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1">
            <Ma2KeyButton
              label="Zoom -"
              title="Zoom Out Layout"
              locked={layoutZoom <= 1}
              onPress={() =>
                setLayoutZoom((z) => Math.max(1, Math.round((z - 0.35) * 100) / 100))
              }
              className="min-h-[38px]"
            />
            <Ma2KeyButton
              label={isFitZoom ? "Fit" : `${Math.round(layoutZoom * 100)}%`}
              title="Zoom to Fit (pas layar tanpa scroll)"
              active={!isFitZoom}
              onPress={() => setLayoutZoom(1)}
              className="min-h-[38px]"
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
              className="min-h-[38px]"
            />
            <Ma2KeyButton
              label={isSyncing ? "..." : "Sync"}
              variant="olive"
              active={isSyncing}
              locked={isSyncing}
              title="Ambil nama Fixture/Group/Preset dari grandMA2 lewat Telnet"
              onPress={onSyncFromTelnet}
              className="min-h-[38px]"
            />
          </div>
        </div>
      ) : isPhoneLandscape ? (
        <div className="flex h-[34px] shrink-0 gap-1">
          <div
            className={`grid flex-1 min-w-0 gap-1 ${
              showfile.layouts.length > 1
                ? "grid-flow-col auto-cols-fr"
                : "grid-cols-1"
            }`}
          >
            {showfile.layouts.map((lay, idx) => (
              <Ma2KeyButton
                key={lay.id}
                label={lay.name === String(lay.id) ? `Layout ${lay.id}` : lay.name}
                variant={idx === safeLayoutIdx ? "yellowTab" : "olive"}
                onPress={() => {
                  setActiveLayoutIdx(idx);
                  setLayoutZoom(1);
                }}
                className="min-h-0 h-full"
              />
            ))}
          </div>
          <div className="grid w-[40%] max-w-[260px] shrink-0 grid-cols-4 gap-1">
          <Ma2KeyButton
            label="Z-"
            title="Zoom Out Layout"
            locked={layoutZoom <= 1}
            onPress={() =>
              setLayoutZoom((z) => Math.max(1, Math.round((z - 0.35) * 100) / 100))
            }
            className="min-h-0 h-full"
          />
          <Ma2KeyButton
            label={isFitZoom ? "Fit" : `${Math.round(layoutZoom * 100)}%`}
            title="Zoom to Fit (pas layar tanpa scroll)"
            active={!isFitZoom}
            onPress={() => setLayoutZoom(1)}
            className="min-h-0 h-full"
          />
          <Ma2KeyButton
            label="Z+"
            title="Zoom In Layout"
            locked={layoutZoom >= 2.4}
            onPress={() =>
              setLayoutZoom((z) =>
                Math.min(2.4, Math.round((z + 0.35) * 100) / 100),
              )
            }
            className="min-h-0 h-full"
          />
          <Ma2KeyButton
            label={isSyncing ? "..." : "Sync"}
            variant="olive"
            active={isSyncing}
            locked={isSyncing}
            title="Ambil nama Fixture/Group/Preset dari grandMA2 lewat Telnet"
            onPress={onSyncFromTelnet}
            className="min-h-0 h-full"
          />
          </div>
        </div>
      ) : (
        <div className="flex md:h-[9.5%] gap-1.5 md:gap-1">
          <div
            className={`grid flex-1 min-w-0 gap-1 ${
              showfile.layouts.length > 1
                ? "grid-flow-col auto-cols-fr"
                : "grid-cols-1"
            }`}
          >
            {showfile.layouts.map((lay, idx) => (
              <Ma2KeyButton
                key={lay.id}
                label={lay.name === String(lay.id) ? `Layout ${lay.id}` : lay.name}
                variant={idx === safeLayoutIdx ? "yellowTab" : "olive"}
                onPress={() => {
                  setActiveLayoutIdx(idx);
                  setLayoutZoom(1);
                }}
                className="min-h-[46px] md:h-full"
              />
            ))}
          </div>

          <div className="grid w-[40%] max-w-[380px] shrink-0 grid-cols-4 gap-1">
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
            label={isFitZoom ? "Fit" : `${Math.round(layoutZoom * 100)}%`}
            title="Zoom to Fit (pas layar tanpa scroll)"
            active={!isFitZoom}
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
            label={isSyncing ? "Sync..." : "Sync MA2"}
            variant="olive"
            active={isSyncing}
            locked={isSyncing}
            title="Ambil nama Fixture/Group/Preset dari grandMA2 lewat Telnet"
            onPress={onSyncFromTelnet}
            className="min-h-[46px] md:h-full"
          />
          </div>
        </div>
      )}

      {/* Interactive 2D Stage Map (Auto Zoom-to-Fit: zero scrollbar at Fit zoom) */}
      <div
        ref={viewportRef}
        onPointerDown={(e) => {
          if (ctrl.locked) return;
          if ((e.target as HTMLElement).closest("[data-fixture-node]")) return;
          if (e.pointerType === "mouse" && e.button !== 0) return;
          // At zoomed-in view (> 100%), let touch drag scroll/pan the stage naturally.
          if (!isFitZoom && e.pointerType === "touch") return;
          const pt = toViewportPoint(e.clientX, e.clientY);
          marqueeStartRef.current = pt;
          setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (marqueeStartRef.current) {
            const pt = toViewportPoint(e.clientX, e.clientY);
            setMarquee({
              x1: marqueeStartRef.current.x,
              y1: marqueeStartRef.current.y,
              x2: pt.x,
              y2: pt.y,
            });
          }
        }}
        onPointerUp={() => {
          if (marqueeStartRef.current && marquee) {
            const vpEl = viewportRef.current;
            const minX = Math.min(marquee.x1, marquee.x2);
            const maxX = Math.max(marquee.x1, marquee.x2);
            const minY = Math.min(marquee.y1, marquee.y2);
            const maxY = Math.max(marquee.y1, marquee.y2);
            const isBox = maxX - minX > 6 || maxY - minY > 6;
            if (isBox && vpEl) {
              const inside: string[] = [];
              vpEl.querySelectorAll<HTMLElement>("[data-fixture-node]").forEach((node) => {
                const key = node.getAttribute("data-fixture-node");
                if (!key) return;
                const r = node.getBoundingClientRect();
                const overlaps =
                  r.left <= maxX &&
                  r.right >= minX &&
                  r.top <= maxY &&
                  r.bottom >= minY;
                if (overlaps) inside.push(key);
              });
              sendFixtureSelection([...selectedFixtureKeys, ...inside], "Box Select");
            } else if (!isBox && selectedFixtureKeys.length > 0) {
              sendFixtureSelection([]);
            }
            marqueeStartRef.current = null;
            setMarquee(null);
          }
        }}
        onPointerCancel={() => {
          marqueeStartRef.current = null;
          setMarquee(null);
        }}
        className={`relative min-h-0 flex-1 select-none rounded-[5px] border border-[#9A6414] bg-[#050507] ${
          isFitZoom
            ? "touch-none flex items-center justify-center overflow-hidden"
            : "ma2-scroll flex items-start justify-start overflow-auto"
        }`}
      >
        {/* Full-viewport Marquee Box (covers entire Layout View including outer margins) */}
        {marquee ? (
          <div
            className="pointer-events-none fixed z-40 border border-amber-400 bg-amber-400/15"
            style={{
              left: `${Math.min(marquee.x1, marquee.x2)}px`,
              top: `${Math.min(marquee.y1, marquee.y2)}px`,
              width: `${Math.abs(marquee.x2 - marquee.x1)}px`,
              height: `${Math.abs(marquee.y2 - marquee.y1)}px`,
            }}
          />
        ) : null}
      {viewportSize ? (
      <div
        ref={canvasRef}
        style={{
          width: `${stageW}px`,
          height: `${stageH}px`,
        }}
        className="select-none relative shrink-0 bg-[#050507]"
      >
        {/* Real grandMA2 Layout Text Labels (<Texts><LayoutElement text="..." /></Texts>) */}
        {(activeLayout?.texts ?? []).map((lbl, idx) => (
          <div
            key={`lbl-${idx}-${lbl.text}`}
            style={{
              left: `${lbl.x}%`,
              top: `${lbl.y}%`,
              fontSize: `${Math.max(8, Math.min(11, tilePx * 0.22))}px`,
            }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded border border-neutral-800/80 bg-black/75 px-1.5 py-0.5 font-semibold tracking-wider text-neutral-300/90"
          >
            {lbl.text}
          </div>
        ))}

        {/* Visual Fixture Nodes (uniform identical squares at exact MA2 positions) */}
        {fixtures.map((fix) => {
          const fixKey = getFixtureKey(fix);
          const isSelected = selectedSet.has(fixKey);
          const isProgrammerActive = programmerActiveSet.has(fixKey);
          const isActiveCursor = Boolean(
            ctrl.activeFixtureKey && ctrl.activeFixtureKey === fixKey,
          );
          const dmx = ctrl.liveDmx?.active
            ? ctrl.liveDmx.fixtures[fixKey]
            : undefined;
          const dimPct =
            typeof dmx?.dim === "number" ? Math.round(dmx.dim) : null;
          const isDimOn = dimPct !== null && dimPct > 0;
          const hasLiveRgb = Boolean(dmx?.color && dmx.color !== "#000000");
          const borderBase =
            fix.color && fix.color !== "#f59e0b" ? fix.color : "#9A6414";
          const beamColor = hasLiveRgb ? (dmx!.color as string) : "#ffffff";
          const beamOpacity =
            dimPct !== null && dimPct > 0
              ? Math.min(1, 0.22 + (dimPct / 100) * 0.78)
              : 0;
          const idLabelPx = Math.max(7, Math.min(12, Math.round(tilePx * 0.29)));
          const barHeightPx = Math.max(2, Math.min(5, Math.round(tilePx * 0.11)));
          const pctFontPx = Math.max(6, Math.min(9, tilePx * 0.19));
          return (
            <button
              key={fixKey}
              type="button"
              data-fixture-node={fixKey}
              title={`${fix.kind === "channel" ? "Ch" : "Fix"} ${fix.id} · ${fix.name}${dimPct !== null ? ` · DIM ${dimPct}%` : ""}`}
              aria-disabled={ctrl.locked || undefined}
              onPointerDown={(e) => {
                if (ctrl.locked) return;
                e.stopPropagation();
              }}
              onClick={(e) => {
                if (ctrl.locked) return;
                e.stopPropagation();
                const next = isSelected
                  ? selectedFixtureKeys.filter((k) => k !== fixKey)
                  : [...selectedFixtureKeys, fixKey];
                sendFixtureSelection(next);
              }}
              style={{
                left: `${fix.x}%`,
                top: `${fix.y}%`,
                width: `${tilePx}px`,
                height: `${tilePx}px`,
                ...(!isSelected && !isActiveCursor
                  ? { borderColor: borderBase }
                  : {}),
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center overflow-hidden rounded-[4px] border-[1.5px] bg-black p-0 transition-transform ${
                ctrl.locked ? "cursor-not-allowed opacity-55" : "cursor-pointer"
              } ${
                isActiveCursor
                  ? "z-30 scale-[1.08] border-[#facc15] ring-2 ring-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.75)]"
                  : isSelected
                    ? "z-20 scale-[1.05] border-[#fde047] shadow-[0_0_10px_rgba(250,204,21,0.55)]"
                    : "z-10 hover:brightness-125"
              }`}
            >
              {/* grandMA2-style fixed-size beam circle (opacity only for zero layout reflow) */}
              {isDimOn ? (
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: beamColor,
                    opacity: beamOpacity,
                  }}
                  className="pointer-events-none absolute top-1/2 left-1/2 h-[76%] w-[76%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                />
              ) : null}

              {/* Crisp Fixture ID (remains legible on black OFF and bright 100% ON circle) */}
              <span
                style={{
                  fontSize: `${idLabelPx}px`,
                  textShadow: isDimOn
                    ? "0 0 3px #000, 0 1px 2px #000, 0 -1px 2px #000"
                    : "0 1px 2px #000",
                }}
                className="relative z-10 max-w-full truncate px-0.5 font-mono font-bold leading-none text-white"
              >
                {fix.kind === "channel" ? `C${fix.id}` : String(fix.id)}
              </span>

              {/* Optional compact dimmer % readout on larger tiles */}
              {dimPct !== null && tilePx >= 40 ? (
                <span
                  style={{
                    fontSize: `${pctFontPx}px`,
                    color: isDimOn ? "#fef08a" : "#71717a",
                    textShadow: isDimOn ? "0 0 2px #000, 0 1px 2px #000" : undefined,
                  }}
                  className="relative z-10 mt-0.5 font-mono font-semibold leading-none"
                >
                  {dimPct}%
                </span>
              ) : null}

              {/* grandMA2-style red bottom bar = active in Programmer (from app edits, cleared on Store/Update/Clear; NOT shown on Highlight) */}
              {isProgrammerActive ? (
                <span
                  aria-hidden="true"
                  style={{ height: `${barHeightPx}px` }}
                  className="pointer-events-none absolute bottom-0 left-0 right-0 bg-[#ff1e1e]"
                />
              ) : null}
            </button>
          );
        })}
      </div>
      ) : null}
      </div>

      {/* Bottom Focus Quick Action Strip */}
      {isCompactPortrait ? (
        <div className="grid shrink-0 grid-cols-5 gap-1.5">
          <Ma2KeyButton
            label="Clear"
            variant="clear"
            locked={ctrl.locked}
            className="min-h-[42px]"
            onPress={() => {
              onSetSelectedFixtureKeys([]);
              ctrl.onImmediateCommand("Clear", "Clear");
            }}
          />
          <Ma2KeyButton label="Highlt" active={ctrl.activeToggles["highlight"]} locked={ctrl.locked} className="min-h-[42px]" onPress={() => ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")} />
          <Ma2KeyButton label="Full" locked={ctrl.locked} className="min-h-[42px]" onPress={() => ctrl.onImmediateCommand("Full", "At Full")} />
          <Ma2KeyButton label="Prev" locked={ctrl.locked} className="min-h-[42px]" onPress={() => ctrl.onStepSelection?.(-1)} />
          <Ma2KeyButton label="Next" locked={ctrl.locked} className="min-h-[42px]" onPress={() => ctrl.onStepSelection?.(1)} />
        </div>
      ) : isPhoneLandscape ? (
        <div className="grid h-[34px] shrink-0 grid-cols-5 gap-1">
          <Ma2KeyButton
            label="Clear"
            variant="clear"
            locked={ctrl.locked}
            className="min-h-0 h-full"
            onPress={() => {
              onSetSelectedFixtureKeys([]);
              ctrl.onImmediateCommand("Clear", "Clear");
            }}
          />
          <Ma2KeyButton label="Highlt" active={ctrl.activeToggles["highlight"]} locked={ctrl.locked} className="min-h-0 h-full" onPress={() => ctrl.onImmediateCommand("Highlight", "Highlight", "highlight")} />
          <Ma2KeyButton label="Full" locked={ctrl.locked} className="min-h-0 h-full" onPress={() => ctrl.onImmediateCommand("Full", "At Full")} />
          <Ma2KeyButton label="Prev" locked={ctrl.locked} className="min-h-0 h-full" onPress={() => ctrl.onStepSelection?.(-1)} />
          <Ma2KeyButton label="Next" locked={ctrl.locked} className="min-h-0 h-full" onPress={() => ctrl.onStepSelection?.(1)} />
        </div>
      ) : (
        <div className="grid md:h-[9.5%] grid-cols-4 sm:grid-cols-7 gap-1.5 md:gap-1">
          <Ma2KeyButton
            label="Clear"
            variant="clear"
            locked={ctrl.locked}
            className="min-h-[46px] md:h-full"
            onPress={() => {
              onSetSelectedFixtureKeys([]);
              ctrl.onImmediateCommand("Clear", "Clear");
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
            onPress={() => ctrl.onStepSelection?.(-1)}
          />
          <Ma2KeyButton
            label="Next"
            locked={ctrl.locked}
            className="min-h-[46px] md:h-full"
            onPress={() => ctrl.onStepSelection?.(1)}
          />
          <Ma2KeyButton
            label="Pos Maker →"
            variant="olive"
            className="min-h-[46px] md:h-full"
            onPress={() => ctrl.onSelectPage("pos-maker")}
          />
          <Ma2KeyButton
            label="Presets →"
            variant="blue"
            className="min-h-[46px] md:h-full"
            onPress={() => ctrl.onSelectPage("pos-presets")}
          />
        </div>
      )}
    </div>
  );
}

interface Ma2PosPresetsPageProps {
  ctrl: Ma2ConsoleController;
  showfile: ShowfileData;
  selectedFixtureKeys: string[];
  onOpenStoreDialog: (presetId: number, mode: StoreDialogActionMode) => void;
  onSyncFromTelnet: () => void;
  isSyncing: boolean;
  onSelectPage: (page: Ma2PageId) => void;
}

export function Ma2PosPresetsPage({
  ctrl,
  showfile,
  selectedFixtureKeys,
  onOpenStoreDialog,
  onSyncFromTelnet,
  isSyncing,
  onSelectPage,
}: Ma2PosPresetsPageProps) {
  const [poolMode, setPoolMode] = useState<
    "recall" | StoreDialogActionMode
  >("recall");
  const [rangePage, setRangePage] = useState<0 | 1>(0);
  const [activePresetId, setActivePresetId] = useState<number | null>(null);
  const [armedPresetId, setArmedPresetId] = useState<number | null>(null);
  const isPhonePortrait = useIsPhonePortrait();
  const isPhoneLandscape = useIsPhoneLandscape();
  const isCompactPortrait = isPhonePortrait && !isPhoneLandscape;

  const startIdx = rangePage * 40;
  const visiblePresets = showfile.positionPresets.slice(startIdx, startIdx + 40);

  const togglePoolMode = (mode: StoreDialogActionMode) => {
    setPoolMode((prev) => (prev === mode ? "recall" : mode));
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 md:gap-1 overflow-hidden">
      {/* Simple Top Page Switcher (Page 1: 1–40, Page 2: 41–80 — no 81–120, no Recall clutter) */}
      <div
        className={`flex shrink-0 items-center gap-1 ${
          isPhoneLandscape ? "h-[34px]" : isCompactPortrait ? "h-[38px]" : "md:h-[9%]"
        }`}
      >
        <div className="grid flex-1 grid-cols-2 gap-1 h-full">
          <Ma2KeyButton
            label="Page 1 (1–40)"
            variant={rangePage === 0 ? "yellowTab" : "dark"}
            onPress={() => setRangePage(0)}
            className="min-h-0 h-full"
          />
          <Ma2KeyButton
            label="Page 2 (41–80)"
            variant={rangePage === 1 ? "yellowTab" : "dark"}
            onPress={() => setRangePage(1)}
            className="min-h-0 h-full"
          />
        </div>
        <div className="flex h-full shrink-0 items-center rounded-[5px] border border-[#9A6414]/60 bg-[#0b0b0c] px-2.5 font-mono text-[11px] text-amber-200">
          {selectedFixtureKeys.length} sel
        </div>
      </div>

      {/* Mode / Armed Hint Banner */}
      {poolMode !== "recall" ? (
        <div className="flex items-center justify-between gap-2 rounded-[5px] border border-[#f59e0b] bg-[#2a1d04] px-2.5 py-1 text-[11px] text-[#fde047]">
          <span>
            {poolMode === "store"
              ? "STORE mode — tap a slot to save position."
              : poolMode === "update"
                ? "UPDATE mode — tap a preset to update."
                : poolMode === "label"
                  ? "LABEL mode — tap a preset to rename."
                  : "DELETE mode — tap a preset to delete."}
          </span>
          <button
            type="button"
            onClick={() => setPoolMode("recall")}
            className="shrink-0 font-semibold underline"
          >
            Done
          </button>
        </div>
      ) : armedPresetId !== null ? (
        <div className="rounded-[5px] border border-sky-400/70 bg-sky-950/50 px-2.5 py-1 text-[11px] text-sky-200">
          Selected <strong>Preset 2.{armedPresetId}</strong> (Selfix) — tap again to apply <strong>At Preset</strong>.
        </div>
      ) : null}

      {/* Native MA2 Position Pool Grid */}
      <div
        className={`grid flex-1 min-h-0 gap-1 ${
          isPhoneLandscape
            ? "grid-cols-8 grid-rows-5"
            : isCompactPortrait
              ? "grid-cols-4 gap-1.5 overflow-y-auto ma2-scroll"
              : "grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 md:grid-rows-5 md:gap-1"
        }`}
      >
        {visiblePresets.map((preset) => {
          const isActive = activePresetId === preset.id;
          const isArmed = armedPresetId === preset.id;
          const displayName = preset.name || "";
          const subText = `2.${String(preset.id).padStart(2, "0")}${
            preset.occupied && preset.mode ? ` · ${preset.mode[0]}` : ""
          }`;
          return (
            <Ma2KeyButton
              key={preset.id}
              label={displayName}
              subLabel={subText}
              title={displayName || `Preset 2.${preset.id}`}
              variant={preset.occupied ? "olive" : "dark"}
              active={isActive}
              locked={ctrl.locked}
              onPress={() => {
                if (poolMode === "recall") {
                  if (selectedFixtureKeys.length > 0) {
                    // Fixtures already selected -> apply At Preset directly (do not Selfix!).
                    setActivePresetId(preset.id);
                    setArmedPresetId(null);
                    ctrl.onImmediateCommand(
                      displayName
                        ? `Pos 2.${preset.id} (${displayName})`
                        : `Pos 2.${preset.id}`,
                      `At Preset 2.${preset.id}`,
                    );
                  } else if (armedPresetId === preset.id) {
                    // 2nd tap on armed preset -> At Preset and clear the Selfix banner!
                    setActivePresetId(preset.id);
                    setArmedPresetId(null);
                    ctrl.onImmediateCommand(
                      displayName
                        ? `Pos 2.${preset.id} (${displayName})`
                        : `Pos 2.${preset.id}`,
                      `At Preset 2.${preset.id}`,
                    );
                  } else {
                    // 1st tap with no selection -> Selfix Preset!
                    setArmedPresetId(preset.id);
                    setActivePresetId(null);
                    ctrl.onImmediateCommand(
                      `Selfix 2.${preset.id}`,
                      `Selfix Preset 2.${preset.id}`,
                    );
                  }
                } else {
                  onOpenStoreDialog(preset.id, poolMode);
                  setPoolMode("recall");
                }
              }}
              className={`${
                isPhoneLandscape
                  ? "min-h-0"
                  : isCompactPortrait
                    ? "min-h-[48px]"
                    : "min-h-[54px] md:min-h-0"
              } ${
                isArmed
                  ? "ring-2 ring-sky-300 border-sky-300"
                  : !preset.occupied
                    ? "border-[#9A6414]/45 text-[#9A6414]/70"
                    : ""
              }`}
            />
          );
        })}
      </div>

      {/* Unified Bottom Action Bar (matches Layout View & Pos Maker thumb zone!) */}
      {isCompactPortrait ? (
        <div className="shrink-0 space-y-1">
          <div className="grid grid-cols-4 gap-1">
            {(
              [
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
                onPress={() => togglePoolMode(m.id)}
                className="min-h-[40px]"
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1">
            <Ma2KeyButton
              label="Clear"
              variant="clear"
              locked={ctrl.locked}
              onPress={() => {
                setArmedPresetId(null);
                setActivePresetId(null);
                ctrl.onImmediateCommand("Clear", "Clear");
              }}
              className="min-h-[40px]"
            />
            <Ma2KeyButton
              label={isSyncing ? "..." : "Sync"}
              variant="olive"
              active={isSyncing}
              locked={isSyncing}
              onPress={onSyncFromTelnet}
              className="min-h-[40px]"
            />
            <Ma2KeyButton
              label="Pos Maker →"
              variant="olive"
              onPress={() => onSelectPage("pos-maker")}
              className="min-h-[40px]"
            />
          </div>
        </div>
      ) : (
        <div
          className={`grid shrink-0 gap-1 ${
            isPhoneLandscape ? "h-[34px] grid-cols-6" : "md:h-[9.5%] grid-cols-7"
          }`}
        >
          <Ma2KeyButton
            label="Clear"
            variant="clear"
            locked={ctrl.locked}
            onPress={() => {
              setArmedPresetId(null);
              setActivePresetId(null);
              ctrl.onImmediateCommand("Clear", "Clear");
            }}
            className="min-h-0 h-full"
          />
          {(
            [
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
              onPress={() => togglePoolMode(m.id)}
              className="min-h-0 h-full"
            />
          ))}
          <Ma2KeyButton
            label={isSyncing ? "..." : "Sync"}
            variant="olive"
            active={isSyncing}
            locked={isSyncing}
            onPress={onSyncFromTelnet}
            className="min-h-0 h-full"
          />
          {!isPhoneLandscape ? (
            <Ma2KeyButton
              label="Layout →"
              onPress={() => onSelectPage("layout-view")}
              className="min-h-0 h-full"
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
