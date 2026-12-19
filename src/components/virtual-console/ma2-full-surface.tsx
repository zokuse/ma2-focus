import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ma2LayoutViewPage,
  Ma2PosPresetsPage,
} from "@/components/virtual-console/ma2-focus-pages";
import {
  Ma2ActionsButtonsPage,
  Ma2EncoderPage,
  Ma2ExecFadersPage,
  Ma2MainPage,
  Ma2MastersPage,
  Ma2PosMakerPage,
  type Ma2ConsoleController,
} from "@/components/virtual-console/ma2-pages";
import {
  Ma2StoreDialog,
  type StoreDialogActionMode,
  type StoreDialogTarget,
} from "@/components/virtual-console/ma2-store-dialog";
import {
  Ma2MobileNav,
  Ma2Sidebar,
  type EncoderPrecision,
  type ExecBankTheme,
  type Ma2PageId,
} from "@/components/virtual-console/ma2-widgets";
import {
  DeltaAccumulator,
  formatMa2EncoderResolutionCommand,
  formatMa2RelativeAttributeCommand,
  getAttributeFullTurnUnits,
} from "@/lib/encoder-command";
import { MultiNodeCoalescer } from "@/lib/pointer-input";
import {
  createDefaultShowfileData,
  createEmptyPositionPresets,
  createEmptyShowfileData,
  parseMa2XmlExport,
  type RigFixture,
  type ShowfileData,
} from "@/lib/showfile-store";

export interface FullSurfaceDispatchEvent {
  nodeId: string;
  controlName: string;
  telnetCommand: string;
}

interface Ma2FullSurfaceProps {
  locked: boolean;
  isRealConnected?: boolean;
  onToggleLock: () => void;
  onAppendToken: (token: string) => void;
  onExecuteBuffer: () => void;
  onDispatchCommand: (ev: FullSurfaceDispatchEvent) => void;
  onLocalStatus?: (controlName: string, message: string, isError?: boolean) => void;
  onPageChange?: (page: Ma2PageId) => void;
}

const SHOWFILE_STORAGE_KEY = "vma2.showfileData.v1";

function loadInitialShowfile(): ShowfileData {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(SHOWFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ShowfileData;
        if (
          Array.isArray(parsed.layouts) &&
          Array.isArray(parsed.positionPresets) &&
          Array.isArray(parsed.groups)
        ) {
          return parsed;
        }
      }
    } catch {
      // fall back to default rig
    }
  }
  return createDefaultShowfileData();
}

const DEFAULT_FADER_VALUES: Record<string, number> = {
  "spd-1": 0.25,
  "spd-2": 0.25,
  "grand-master": 0.92,
  "exec-1-1": 0.45,
  "exec-1-2": 0.52,
  "exec-1-3": 0.58,
  "exec-1-4": 0.65,
  "exec-1-5": 0.7,
  "exec-1-6": 0.75,
  "exec-1-7": 0.8,
  "exec-1-8": 0.86,
  "exec-1-9": 0.8,
  "exec-1-10": 0.75,
  "exec-1-11": 0.7,
  "exec-1-12": 0.64,
  "exec-1-13": 0.58,
  "exec-1-14": 0.52,
  "exec-1-15": 0.45,
  "exec-1-16": 0.46,
  "exec-1-17": 0.4,
  "exec-1-18": 0.34,
  "exec-1-19": 0.27,
  "exec-1-20": 0.21,
  "exec-1-21": 0.16,
  "exec-1-22": 0.12,
  "exec-1-23": 0.08,
  "exec-1-24": 0.12,
  "exec-1-25": 0.16,
  "exec-1-26": 0.22,
  "exec-1-27": 0.28,
  "exec-1-28": 0.34,
  "exec-1-29": 0.4,
  "exec-1-30": 0.47,
};

export function Ma2FullSurface({
  locked,
  isRealConnected = false,
  onToggleLock,
  onAppendToken,
  onExecuteBuffer,
  onDispatchCommand,
  onLocalStatus,
  onPageChange,
}: Ma2FullSurfaceProps) {
  const [activePage, setActivePage] = useState<Ma2PageId>("main");
  const [maShift, setMaShift] = useState(false);
  const [precision, setPrecision] = useState<EncoderPrecision>("normal");
  const [execTheme, setExecTheme] = useState<ExecBankTheme>("dynamic");
  const [faderPage, setFaderPage] = useState(1);
  const [buttonPage, setButtonPage] = useState(1);
  const [channelPage, setChannelPage] = useState(1);
  const [screenNumber, setScreenNumber] = useState(1);
  const [presetType, setPresetType] = useState("DIMMER");
  const [activeToggles, setActiveToggles] = useState<Record<string, boolean>>(
    {},
  );
  const [faderValues, setFaderValues] =
    useState<Record<string, number>>(DEFAULT_FADER_VALUES);
  const [encoderValues, setEncoderValues] = useState<Record<string, number>>({
    dim: 0.5,
    "enc-1": 0.2,
    "enc-2": 0.4,
    "enc-3": 0.6,
    "enc-4": 0.8,
    pan: 0.5,
    tilt: 0.5,
  });
  const [panTilt, setPanTilt] = useState({
    pan: 0,
    tilt: 0,
    panLocked: false,
    tiltLocked: false,
    panInverted: false,
    tiltInverted: false,
  });

  const [showfile, setShowfile] = useState<ShowfileData>(loadInitialShowfile);
  const [selectedFixtureIds, setSelectedFixtureIds] = useState<number[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [storeDialog, setStoreDialog] = useState<StoreDialogTarget | null>(
    null,
  );
  const [attrOffsets, setAttrOffsets] = useState<Record<string, number>>({});

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SHOWFILE_STORAGE_KEY,
        JSON.stringify(showfile),
      );
    } catch {
      // ignore storage quota
    }
  }, [showfile]);

  const coalescerRef = useRef<MultiNodeCoalescer<FullSurfaceDispatchEvent> | null>(
    null,
  );
  const deltaAccRef = useRef<
    DeltaAccumulator<{ label: string; attrName: string }> | null
  >(null);
  const dispatchRef = useRef(onDispatchCommand);
  useEffect(() => {
    dispatchRef.current = onDispatchCommand;
  }, [onDispatchCommand]);
  const localStatusRef = useRef(onLocalStatus);
  useEffect(() => {
    localStatusRef.current = onLocalStatus;
  }, [onLocalStatus]);

  useEffect(() => {
    const coalescer = new MultiNodeCoalescer<FullSurfaceDispatchEvent>(65);
    const deltaAcc = new DeltaAccumulator<{ label: string; attrName: string }>(
      60,
    );
    coalescerRef.current = coalescer;
    deltaAccRef.current = deltaAcc;
    return () => {
      coalescer.clearAll();
      deltaAcc.clearAll();
    };
  }, []);

  const selectPage = useCallback(
    (next: Ma2PageId) => {
      setActivePage(next);
      onPageChange?.(next);
    },
    [onPageChange],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (storeDialog) {
          setStoreDialog(null);
        } else if (activePage !== "main") {
          selectPage("main");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activePage, selectPage, storeDialog]);

  const sendImmediate = useCallback(
    (name: string, cmd: string, toggleKey?: string) => {
      if (toggleKey) {
        setActiveToggles((prev) => ({
          ...prev,
          [toggleKey]: !prev[toggleKey],
        }));
      }
      if (cmd === "ClearAll") {
        setSelectedFixtureIds([]);
        setAttrOffsets({});
      } else if (cmd === "Clear") {
        if (selectedFixtureIds.length > 0) {
          setSelectedFixtureIds([]);
        } else {
          setAttrOffsets({});
        }
      }
      dispatchRef.current({
        nodeId: toggleKey ?? `btn-${name}`,
        controlName: name,
        telnetCommand: cmd,
      });
    },
    [selectedFixtureIds.length],
  );

  const scheduleThrottled = useCallback(
    (nodeId: string, controlName: string, telnetCommand: string) => {
      coalescerRef.current?.dispatch(
        nodeId,
        {
          nodeId,
          controlName,
          telnetCommand,
        },
        (payload) => dispatchRef.current(payload),
      );
    },
    [],
  );

  const handleUpdateFixtures = useCallback(
    (layoutId: number, nextFixtures: RigFixture[]) => {
      setShowfile((prev) => ({
        ...prev,
        source: "manual",
        layouts: prev.layouts.map((l) =>
          l.id === layoutId ? { ...l, fixtures: nextFixtures } : l,
        ),
      }));
    },
    [],
  );

  const handleSyncFromTelnet = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/telnet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const data = await res.json();
      if (!data.ok) {
        localStatusRef.current?.(
          "Sync Showfile",
          data.errorMessage ?? "Sync gagal — pastikan Telnet Real terhubung",
          true,
        );
        return;
      }

      const fetchedFixtures = (data.fixtures ?? []) as RigFixture[];
      const textFixtures = (data.textFixtures ?? []) as Array<{
        id: number;
        name: string;
      }>;
      const fetchedGroups = (data.groups ?? []) as Array<{
        id: number;
        name: string;
      }>;
      const fetchedPresets = (data.presets ?? []) as Array<{
        id: number;
        name: string;
      }>;
      const fetchedLayouts = (data.layouts ?? []) as Array<{
        id: number;
        name: string;
        aspectRatio?: number;
        fixtures?: RigFixture[];
      }>;
      const activePages = (data.activePages ?? {}) as {
        faderPage?: number;
        buttonPage?: number;
      };
      if (activePages.faderPage && activePages.faderPage > 0) {
        setFaderPage(activePages.faderPage);
      }
      if (activePages.buttonPage && activePages.buttonPage > 0) {
        setButtonPage(activePages.buttonPage);
      }

      setShowfile((prev) => {
        // Start from 120 empty slots so default placeholder names never linger after real MA2 sync
        const syncedPresetMap = new Map(
          createEmptyPositionPresets(120).map((p) => [p.id, p]),
        );
        for (const fp of fetchedPresets) {
          syncedPresetMap.set(fp.id, {
            id: fp.id,
            name: fp.name,
            occupied: true,
            mode: "Selective",
          });
        }
        const nextPresets = Array.from(syncedPresetMap.values()).sort(
          (a, b) => a.id - b.id,
        );

        const nextGroups = fetchedGroups;

        const existingPositions = new Map(
          (prev.layouts[0]?.fixtures ?? []).map((f) => [f.id, f]),
        );

        const layoutsWithFixtures = fetchedLayouts.filter(
          (l) => Array.isArray(l.fixtures),
        );

        let nextLayouts: ShowfileData["layouts"];
        if (layoutsWithFixtures.length > 0) {
          nextLayouts = layoutsWithFixtures.map((l) => ({
            id: l.id,
            name: l.name,
            aspectRatio: l.aspectRatio,
            fixtures: l.fixtures ?? [],
          }));
          // Put the first non-empty layout first if Layout 1 is empty so operator sees fixtures immediately
          if (
            nextLayouts[0]?.fixtures.length === 0 &&
            nextLayouts.some((l) => l.fixtures.length > 0)
          ) {
            const nonEmptyIdx = nextLayouts.findIndex((l) => l.fixtures.length > 0);
            const [firstPopulated] = nextLayouts.splice(nonEmptyIdx, 1);
            nextLayouts.unshift(firstPopulated);
          }
        } else {
          let syncedFixtures: RigFixture[];
          if (fetchedFixtures.length > 0) {
            syncedFixtures = fetchedFixtures;
          } else if (textFixtures.length > 0) {
            syncedFixtures = textFixtures.map((ff, idx) => {
              const existing = existingPositions.get(ff.id);
              const col = idx % 8;
              const row = Math.floor(idx / 8);
              return {
                id: ff.id,
                name: ff.name,
                x: existing?.x ?? 12 + col * 10.5,
                y: existing?.y ?? 18 + row * 15,
                color: existing?.color ?? "#f59e0b",
              };
            });
          } else {
            syncedFixtures = prev.layouts[0]?.fixtures ?? [];
          }

          nextLayouts = [
            {
              id: fetchedLayouts[0]?.id ?? prev.layouts[0]?.id ?? 1,
              name:
                fetchedLayouts[0]?.name ??
                prev.layouts[0]?.name ??
                "Synced Showfile Rig",
              fixtures: syncedFixtures,
            },
          ];
        }

        return {
          source: "telnet",
          syncedAt: new Date().toLocaleTimeString("id-ID", { hour12: false }),
          layouts: nextLayouts,
          groups: nextGroups,
          positionPresets: nextPresets,
        };
      });

      const fixCount = fetchedFixtures.length || textFixtures.length;
      localStatusRef.current?.(
        "Sync Showfile MA2",
        `Sync (${data.syncMode ?? "telnet"}): ${fixCount} Fix, ${fetchedGroups.length} Grp, ${fetchedPresets.length} Pos`,
      );
    } catch (err) {
      localStatusRef.current?.(
        "Sync Showfile",
        `Sync Error: ${err instanceof Error ? err.message : "Network error"}`,
        true,
      );
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const handleImportXmlFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseMa2XmlExport(text);
      setShowfile((prev) => {
        const nextLayouts =
          parsed.fixtures.length > 0
            ? [
                {
                  id: 1,
                  name: parsed.layoutName ?? file.name.replace(/\.xml$/i, ""),
                  aspectRatio: parsed.aspectRatio,
                  fixtures: parsed.fixtures,
                },
                ...prev.layouts.filter((l) => l.id !== 1),
              ]
            : prev.layouts;

        const basePresets =
          parsed.presets.length > 0 || prev.source === "default"
            ? createEmptyPositionPresets(120)
            : [...prev.positionPresets];
        const nextPresets = [...basePresets];
        if (parsed.presets.length > 0) {
          for (const pp of parsed.presets) {
            const idx = nextPresets.findIndex((x) => x.id === pp.id);
            if (idx >= 0) {
              nextPresets[idx] = {
                ...nextPresets[idx],
                name: pp.name,
                occupied: true,
              };
            } else {
              nextPresets.push({ id: pp.id, name: pp.name, occupied: true });
            }
          }
        }

        const nextGroups =
          parsed.groups.length > 0
            ? parsed.groups
            : prev.source === "default"
              ? []
              : prev.groups;

        return {
          source: "xml",
          syncedAt: new Date().toLocaleTimeString("id-ID", { hour12: false }),
          layouts: nextLayouts,
          groups: nextGroups,
          positionPresets: nextPresets.sort((a, b) => a.id - b.id),
        };
      });

      localStatusRef.current?.(
        "Import XML",
        `Loaded ${file.name}: ${parsed.fixtures.length} Fix, ${parsed.presets.length} Pos, ${parsed.groups.length} Grp`,
      );
    } catch (err) {
      localStatusRef.current?.(
        "Import XML Error",
        err instanceof Error ? err.message : "XML invalid",
        true,
      );
    }
  }, []);

  const autoSyncedOnConnectRef = useRef(false);
  useEffect(() => {
    if (!isRealConnected) {
      autoSyncedOnConnectRef.current = false;
      return;
    }
    if (!autoSyncedOnConnectRef.current) {
      autoSyncedOnConnectRef.current = true;
      setShowfile((prev) =>
        prev.source === "default" ? createEmptyShowfileData() : prev,
      );
      void handleSyncFromTelnet();
    }
  }, [isRealConnected, handleSyncFromTelnet]);

  const handleOpenStoreDialog = useCallback(
    (presetId: number, mode: StoreDialogActionMode) => {
      const preset = showfile.positionPresets.find((p) => p.id === presetId);
      const nextEmpty =
        showfile.positionPresets.find((p) => !p.occupied)?.id ??
        presetId + 1;
      setStoreDialog({
        mode,
        presetId,
        presetName: preset?.name ?? `Pos ${String(presetId).padStart(2, "0")}`,
        occupied: Boolean(preset?.occupied),
        nextEmptyId: nextEmpty,
      });
    },
    [showfile.positionPresets],
  );

  const ctrl: Ma2ConsoleController = {
    locked,
    onToggleLock,
    maShift,
    onToggleMaShift: () => setMaShift((v) => !v),
    precision,
    onChangePrecision: (next) => {
      setPrecision(next);
      sendImmediate(
        `Encoder ${next.toUpperCase()}`,
        formatMa2EncoderResolutionCommand(next),
      );
    },
    execTheme,
    faderPage,
    buttonPage,
    channelPage,
    onChangeFaderPage: (delta) => {
      const next = Math.max(1, Math.min(99, faderPage + delta));
      setFaderPage(next);
      sendImmediate(
        `FaderPage ${next}`,
        delta > 0 ? `FaderPage +` : `FaderPage -`,
      );
    },
    onChangeButtonPage: (delta) => {
      const next = Math.max(1, Math.min(99, buttonPage + delta));
      setButtonPage(next);
      sendImmediate(
        `ButtonPage ${next}`,
        delta > 0 ? `ButtonPage +` : `ButtonPage -`,
      );
    },
    onChangeChannelPage: (delta) => {
      const next = Math.max(1, Math.min(99, channelPage + delta));
      setChannelPage(next);
      sendImmediate(
        `ChannelPage ${next}`,
        delta > 0 ? `ChannelPage +` : `ChannelPage -`,
      );
    },
    presetType,
    onSelectPresetType: (preset) => {
      setPresetType(preset);
      sendImmediate(`PresetType ${preset}`, `PresetType "${preset}"`);
    },
    activeToggles,
    faderValues,
    encoderValues,
    panTilt,
    onPanTiltMove: (nextPan, nextTilt) => {
      setPanTilt((prev) => ({
        ...prev,
        pan: nextPan,
        tilt: nextTilt,
      }));
      setEncoderValues((prev) => ({
        ...prev,
        pan: (nextPan + 1) / 2,
        tilt: (nextTilt + 1) / 2,
      }));
      const panDeg = Math.round(
        nextPan * 270 * (panTilt.panInverted ? -1 : 1),
      );
      const tiltDeg = Math.round(
        nextTilt * 135 * (panTilt.tiltInverted ? -1 : 1),
      );
      setAttrOffsets((prev) => ({ ...prev, Pan: panDeg, Tilt: tiltDeg }));
      scheduleThrottled(
        "pan-pad-abs",
        `Pan ${panDeg}°`,
        `Attribute "Pan" At ${panDeg}`,
      );
      scheduleThrottled(
        "tilt-pad-abs",
        `Tilt ${tiltDeg}°`,
        `Attribute "Tilt" At ${tiltDeg}`,
      );
    },
    onPanTiltDelta: (dxNorm, dyNorm) => {
      const signedDx = dxNorm * (panTilt.panInverted ? -1 : 1);
      const signedDy = dyNorm * (panTilt.tiltInverted ? -1 : 1);
      const deltaPanDeg = signedDx * 135;
      const deltaTiltDeg = signedDy * 90;

      setPanTilt((prev) => {
        const nextPan = Math.max(-1, Math.min(1, prev.pan + signedDx));
        const nextTilt = Math.max(-1, Math.min(1, prev.tilt + signedDy));
        return { ...prev, pan: nextPan, tilt: nextTilt };
      });
      setEncoderValues((prev) => ({
        ...prev,
        pan: (((prev.pan ?? 0.5) + signedDx / 2) % 1 + 1) % 1,
        tilt: (((prev.tilt ?? 0.5) + signedDy / 2) % 1 + 1) % 1,
      }));

      if (Math.abs(deltaPanDeg) >= 0.05) {
        setAttrOffsets((prev) => ({
          ...prev,
          Pan: Math.round(((prev.Pan ?? 0) + deltaPanDeg) * 10) / 10,
        }));
        deltaAccRef.current?.push(
          "attr:Pan",
          deltaPanDeg,
          { label: "Pan", attrName: "Pan" },
          (sumDelta, meta) => {
            const cmd = formatMa2RelativeAttributeCommand(
              meta.attrName,
              sumDelta,
            );
            if (!cmd) return;
            dispatchRef.current({
              nodeId: "attr-Pan",
              controlName: meta.label,
              telnetCommand: cmd,
            });
          },
        );
      }
      if (Math.abs(deltaTiltDeg) >= 0.05) {
        setAttrOffsets((prev) => ({
          ...prev,
          Tilt: Math.round(((prev.Tilt ?? 0) + deltaTiltDeg) * 10) / 10,
        }));
        deltaAccRef.current?.push(
          "attr:Tilt",
          deltaTiltDeg,
          { label: "Tilt", attrName: "Tilt" },
          (sumDelta, meta) => {
            const cmd = formatMa2RelativeAttributeCommand(
              meta.attrName,
              sumDelta,
            );
            if (!cmd) return;
            dispatchRef.current({
              nodeId: "attr-Tilt",
              controlName: meta.label,
              telnetCommand: cmd,
            });
          },
        );
      }
    },
    onPanTiltReset: () => {
      setPanTilt((prev) => ({ ...prev, pan: 0, tilt: 0 }));
      setEncoderValues((prev) => ({ ...prev, pan: 0.5, tilt: 0.5 }));
      setAttrOffsets((prev) => ({ ...prev, Pan: 0, Tilt: 0 }));
      sendImmediate("Reset Pan", `Attribute "Pan" At 0`);
      sendImmediate("Reset Tilt", `Attribute "Tilt" At 0`);
    },
    onTogglePanLock: () =>
      setPanTilt((prev) => ({ ...prev, panLocked: !prev.panLocked })),
    onToggleTiltLock: () =>
      setPanTilt((prev) => ({ ...prev, tiltLocked: !prev.tiltLocked })),
    onTogglePanInvert: () =>
      setPanTilt((prev) => ({ ...prev, panInverted: !prev.panInverted })),
    onToggleTiltInvert: () =>
      setPanTilt((prev) => ({ ...prev, tiltInverted: !prev.tiltInverted })),
    onFaderChange: (key, value) => {
      setFaderValues((prev) => ({ ...prev, [key]: value }));
    },
    onFaderCommit: (key, label, cmd) => {
      scheduleThrottled(key, label, cmd);
    },
    onEncoderStep: (key, label, attrName, deltaNorm, nextVal) => {
      setEncoderValues((prev) => ({ ...prev, [key]: nextVal }));
      const deltaUnits = deltaNorm * getAttributeFullTurnUnits(attrName);
      setAttrOffsets((prev) => ({
        ...prev,
        [attrName]: Math.round(((prev[attrName] ?? 0) + deltaUnits) * 10) / 10,
      }));
      deltaAccRef.current?.push(
        `attr:${attrName}`,
        deltaUnits,
        { label, attrName },
        (sumDelta, meta) => {
          const cmd = formatMa2RelativeAttributeCommand(
            meta.attrName,
            sumDelta,
          );
          if (!cmd) return;
          dispatchRef.current({
            nodeId: `attr-${meta.attrName}`,
            controlName: meta.label,
            telnetCommand: cmd,
          });
        },
      );
    },
    onImmediateCommand: sendImmediate,
    onTokenKey: onAppendToken,
    onExecuteBuffer,
    onSelectPage: selectPage,
    showfile,
    selectedFixtureIds,
    attrOffsets,
  };

  return (
    <div className="flex flex-1 w-full flex-col bg-black">
      {/* Touch-friendly horizontal mobile navigation (< 768px / HP) */}
      <Ma2MobileNav
        activePage={activePage}
        onSelectPage={selectPage}
        execTheme={execTheme}
        onToggleExecTheme={() =>
          setExecTheme((t) => (t === "dynamic" ? "fixed" : "dynamic"))
        }
      />

      <div className="flex flex-1 w-full items-stretch md:items-center justify-center overflow-x-auto bg-black p-1 sm:p-2">
        <div
          className={`mx-auto flex-1 md:flex-initial w-full rounded-xl border border-[#7c4d0d] bg-black p-1.5 sm:p-2 shadow-[0_0_40px_rgba(245,158,11,0.06)] md:aspect-[16/10] md:min-h-[430px] md:max-w-[min(100%,calc((100vh-66px)*1.6))] ${
            activePage === "main"
              ? "min-w-[720px] min-h-[470px] md:min-w-0"
              : "min-h-[calc(100vh-118px)] md:min-h-[430px]"
          }`}
        >
          <div className="flex h-full gap-2">
          {/* Main Interactive Page Stage */}
          <div className="min-w-0 flex-1">
            {activePage === "main" ? (
              <Ma2MainPage ctrl={ctrl} />
            ) : activePage === "layout-view" ? (
              <Ma2LayoutViewPage
                ctrl={ctrl}
                showfile={showfile}
                selectedFixtureIds={selectedFixtureIds}
                onSetSelectedFixtureIds={setSelectedFixtureIds}
                onUpdateFixtures={handleUpdateFixtures}
                onSyncFromTelnet={handleSyncFromTelnet}
                onImportXmlFile={handleImportXmlFile}
                isSyncing={isSyncing}
              />
            ) : activePage === "pos-maker" ? (
              <Ma2PosMakerPage ctrl={ctrl} />
            ) : activePage === "pos-presets" ? (
              <Ma2PosPresetsPage
                ctrl={ctrl}
                showfile={showfile}
                selectedFixtureIds={selectedFixtureIds}
                onOpenStoreDialog={handleOpenStoreDialog}
                onSyncFromTelnet={handleSyncFromTelnet}
                isSyncing={isSyncing}
                onSelectPage={selectPage}
              />
            ) : activePage === "encoder" ? (
              <Ma2EncoderPage ctrl={ctrl} />
            ) : activePage === "exec-1-15" ? (
              <Ma2ExecFadersPage ctrl={ctrl} startExec={1} />
            ) : activePage === "exec-16-30" ? (
              <Ma2ExecFadersPage ctrl={ctrl} startExec={16} />
            ) : activePage === "actions-buttons" ? (
              <Ma2ActionsButtonsPage ctrl={ctrl} />
            ) : (
              <Ma2MastersPage ctrl={ctrl} />
            )}
          </div>

          {/* Persistent Right TouchOSC Sidebar */}
          <Ma2Sidebar
            activePage={activePage}
            onSelectPage={selectPage}
            execTheme={execTheme}
            onToggleExecTheme={() =>
              setExecTheme((t) => (t === "dynamic" ? "fixed" : "dynamic"))
            }
            screenNumber={screenNumber}
            onChangeScreen={(delta) => {
              const next = Math.max(1, Math.min(6, screenNumber + delta));
              setScreenNumber(next);
              sendImmediate(`Screen ${next}`, `View ${next}`);
            }}
            faderPage={faderPage}
            buttonPage={buttonPage}
            onChangeFaderPage={ctrl.onChangeFaderPage}
            onChangeButtonPage={ctrl.onChangeButtonPage}
            locked={locked}
          />
        </div>
      </div>
      </div>

      {/* Store / Overwrite / Merge / Update / Delete / Label Popup */}
      {storeDialog ? (
        <Ma2StoreDialog
          target={storeDialog}
          onClose={() => setStoreDialog(null)}
          onConfirmStore={({
            presetId,
            method,
            scope,
            activeOnly,
            labelName,
          }) => {
            const scopeFlag =
              scope === "Global"
                ? "/global"
                : scope === "Universal"
                  ? "/universal"
                  : "/selective";
            const useFlag = activeOnly ? "/use=active" : "/use=all";
            const methodFlag =
              method === "overwrite"
                ? "/overwrite"
                : method === "merge"
                  ? "/merge"
                  : method === "remove"
                    ? "/remove"
                    : "";

            const safeLabel = (labelName ?? "").replace(/["\r\n;]/g, " ").trim();
            const namePart =
              safeLabel && method !== "remove" ? ` "${safeLabel}"` : "";
            const cmd = [
              `Store Preset 2.${presetId}${namePart}`,
              methodFlag,
              scopeFlag,
              useFlag,
              "/noconfirm",
            ]
              .filter(Boolean)
              .join(" ");

            sendImmediate(`Store 2.${presetId} (${method})`, cmd);

            setShowfile((prev) => ({
              ...prev,
              positionPresets: prev.positionPresets.map((p) =>
                p.id === presetId
                  ? {
                      ...p,
                      name:
                        method === "remove"
                          ? ""
                          : safeLabel ||
                            p.name ||
                            `Pos ${String(presetId).padStart(2, "0")}`,
                      occupied: method !== "remove",
                      mode: scope,
                    }
                  : p,
              ),
            }));
            setStoreDialog(null);
          }}
          onConfirmUpdate={({ presetId, method }) => {
            const flag =
              method === "add"
                ? "/addnewcontent /noconfirm"
                : "/noconfirm";
            sendImmediate(
              `Update 2.${presetId}`,
              `Update Preset 2.${presetId} ${flag}`,
            );
            setStoreDialog(null);
          }}
          onConfirmDelete={(presetId) => {
            sendImmediate(
              `Delete 2.${presetId}`,
              `Delete Preset 2.${presetId} /noconfirm`,
            );
            setShowfile((prev) => ({
              ...prev,
              positionPresets: prev.positionPresets.map((p) =>
                p.id === presetId
                  ? {
                      ...p,
                      name: "",
                      occupied: false,
                      mode: undefined,
                    }
                  : p,
              ),
            }));
            setStoreDialog(null);
          }}
          onConfirmLabel={(presetId, nextName) => {
            sendImmediate(
              `Label 2.${presetId}`,
              `Label Preset 2.${presetId} "${nextName}"`,
            );
            setShowfile((prev) => ({
              ...prev,
              positionPresets: prev.positionPresets.map((p) =>
                p.id === presetId ? { ...p, name: nextName } : p,
              ),
            }));
            setStoreDialog(null);
          }}
        />
      ) : null}
    </div>
  );
}
