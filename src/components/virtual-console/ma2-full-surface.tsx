import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ma2LayoutViewPage,
  Ma2PosPresetsPage,
} from "@/components/virtual-console/ma2-focus-pages";
import {
  Ma2EncoderPage,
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
  type ConsoleStatusTone,
  type EncoderPrecision,
  type Ma2PageId,
} from "@/components/virtual-console/ma2-widgets";
import {
  DeltaAccumulator,
  clampEncoderValue,
  formatMa2RelativeAttributeCommand,
  getMa2EncoderClickUnits,
} from "@/lib/encoder-command";
import { MA2_ENCODER_CLICKS_PER_REV } from "@/lib/fader-rotary-math";
import { MultiNodeCoalescer } from "@/lib/pointer-input";
import {
  createDefaultShowfileData,
  createEmptyPositionPresets,
  createEmptyShowfileData,
  decodeFixtureDmx,
  getFixtureKey,
  type FixtureLiveDmx,
  type Ma2EncoderResolution,
  type RigFixture,
  type ShowfileData,
} from "@/lib/showfile-store";
import { sanitizeMa2QuotedText } from "@/lib/telnet-protocol";

export interface FullSurfaceDispatchEvent {
  nodeId: string;
  controlName: string;
  telnetCommand: string;
}

interface Ma2FullSurfaceProps {
  locked: boolean;
  isRealConnected?: boolean;
  luaAllowed?: boolean;
  apiToken?: string;
  onAuthRequired?: () => void;
  statusTone: ConsoleStatusTone;
  statusLabel: string;
  onOpenSettings: () => void;
  onToggleLock: () => void;
  onAppendToken: (token: string) => void;
  onExecuteBuffer: () => void;
  onDispatchCommand: (ev: FullSurfaceDispatchEvent) => Promise<boolean> | void;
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

export function Ma2FullSurface({
  locked,
  isRealConnected = false,
  luaAllowed = true,
  apiToken = "",
  onAuthRequired,
  statusTone,
  statusLabel,
  onOpenSettings,
  onToggleLock,
  onAppendToken,
  onExecuteBuffer,
  onDispatchCommand,
  onLocalStatus,
  onPageChange,
}: Ma2FullSurfaceProps) {
  const [activePage, setActivePage] = useState<Ma2PageId>("pos-maker");
  const [maShift, setMaShift] = useState(false);
  const [precision, setPrecision] = useState<EncoderPrecision>("normal");
  const [attrResolutions, setAttrResolutions] = useState<
    Record<string, Ma2EncoderResolution>
  >(() => loadInitialShowfile().encoderResolutions ?? {});
  const [alignMode, setAlignMode] = useState<number>(0);
  const [presetType, setPresetType] = useState("DIMMER");
  const [activeToggles, setActiveToggles] = useState<Record<string, boolean>>(
    {},
  );
  const [encoderValues, setEncoderValues] = useState<Record<string, number>>({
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
  const [selectedFixtureKeys, setSelectedFixtureKeys] = useState<string[]>([]);
  const [activeFixtureKey, setActiveFixtureKey] = useState<string | null>(null);
  const [programmerActiveKeys, setProgrammerActiveKeys] = useState<string[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [storeDialog, setStoreDialog] = useState<StoreDialogTarget | null>(
    null,
  );
  const [attrOffsets, setAttrOffsets] = useState<Record<string, number>>({});
  const [encoderResetNonce, setEncoderResetNonce] = useState(0);
  const [serverUpdateAvailable, setServerUpdateAvailable] = useState(false);
  const initialBuildIdRef = useRef<string | null>(null);
  const showfileVersionRef = useRef<number>(0);
  const [liveDmx, setLiveDmx] = useState<{
    active: boolean;
    fixtures: Record<string, FixtureLiveDmx>;
  }>({ active: false, fixtures: {} });
  const dmxUniversesRef = useRef<Map<number, Uint8Array>>(new Map());
  const dmxActiveRef = useRef<boolean>(false);
  const redecodeLiveDmxRef = useRef<() => void>(() => {});
  const lastManualPosEditMsRef = useRef(0);
  const showfileFixturesRef = useRef<RigFixture[]>([]);
  const activeFixtureKeyRef = useRef<string | null>(null);
  const selectedFixtureKeysRef = useRef<string[]>([]);
  const presetTypeRef = useRef<string>(presetType);
  useEffect(() => {
    const lay = showfile.layouts[0]?.fixtures ?? [];
    const extra = showfile.patchFixtures ?? [];
    showfileFixturesRef.current = extra.length > 0 ? [...lay, ...extra] : lay;
    if (dmxActiveRef.current && dmxUniversesRef.current.size > 0) {
      redecodeLiveDmxRef.current();
    }
  }, [showfile.layouts, showfile.patchFixtures]);
  useEffect(() => {
    activeFixtureKeyRef.current = activeFixtureKey;
  }, [activeFixtureKey]);
  useEffect(() => {
    selectedFixtureKeysRef.current = selectedFixtureKeys;
  }, [selectedFixtureKeys]);
  useEffect(() => {
    presetTypeRef.current = presetType;
  }, [presetType]);

  const applyLivePanTiltToControls = useCallback(
    (fix: RigFixture | undefined, liveVal: FixtureLiveDmx | undefined) => {
      if (!liveVal || Date.now() - lastManualPosEditMsRef.current <= 350) return;
      const hasPan = typeof liveVal.pan === "number";
      const hasTilt = typeof liveVal.tilt === "number";
      if (!hasPan && !hasTilt) return;

      setAttrOffsets((prev) => {
        const nextPan = hasPan ? (liveVal.pan as number) : prev.Pan;
        const nextTilt = hasTilt ? (liveVal.tilt as number) : prev.Tilt;
        if (
          (prev.Pan ?? NaN) === (nextPan ?? NaN) &&
          (prev.Tilt ?? NaN) === (nextTilt ?? NaN)
        ) {
          return prev;
        }
        return {
          ...prev,
          ...(hasPan ? { Pan: liveVal.pan as number } : {}),
          ...(hasTilt ? { Tilt: liveVal.tilt as number } : {}),
        };
      });

      const ch = fix?.dmxChannels;
      const toNormSigned = (deg: number, minD: number, maxD: number) => {
        const span = maxD - minD;
        if (!Number.isFinite(span) || Math.abs(span) < 0.001) return 0;
        return Math.max(-1, Math.min(1, ((deg - minD) / span) * 2 - 1));
      };
      const panNorm = hasPan
        ? toNormSigned(liveVal.pan as number, ch?.panMinDeg ?? -270, ch?.panMaxDeg ?? 270)
        : undefined;
      const tiltNorm = hasTilt
        ? toNormSigned(liveVal.tilt as number, ch?.tiltMinDeg ?? -135, ch?.tiltMaxDeg ?? 135)
        : undefined;

      setPanTilt((prev) => {
        const nextPan = panNorm !== undefined ? panNorm : prev.pan;
        const nextTilt = tiltNorm !== undefined ? tiltNorm : prev.tilt;
        if (
          Math.abs(nextPan - prev.pan) < 0.002 &&
          Math.abs(nextTilt - prev.tilt) < 0.002
        ) {
          return prev;
        }
        return { ...prev, pan: nextPan, tilt: nextTilt };
      });

      setEncoderValues((prev) => {
        const nextPanEnc = panNorm !== undefined ? (panNorm + 1) / 2 : prev.pan;
        const nextTiltEnc = tiltNorm !== undefined ? (tiltNorm + 1) / 2 : prev.tilt;
        if (
          Math.abs((nextPanEnc ?? 0.5) - (prev.pan ?? 0.5)) < 0.002 &&
          Math.abs((nextTiltEnc ?? 0.5) - (prev.tilt ?? 0.5)) < 0.002
        ) {
          return prev;
        }
        return {
          ...prev,
          ...(panNorm !== undefined ? { pan: nextPanEnc } : {}),
          ...(tiltNorm !== undefined ? { tilt: nextTiltEnc } : {}),
          ...(presetTypeRef.current === "POSITION"
            ? {
                ...(panNorm !== undefined ? { "enc-1": nextPanEnc } : {}),
                ...(tiltNorm !== undefined ? { "enc-2": nextTiltEnc } : {}),
              }
            : {}),
        };
      });
    },
    [],
  );

  // Subscribe to passive server-side Art-Net SSE stream for real-time dimmer, RGB, and Pan/Tilt feedback.
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const decodeBase64 = (b64: string): Uint8Array => {
      const bin = window.atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    };

    const applyDecodedDmx = (isActive: boolean) => {
      const uMap = dmxUniversesRef.current;
      const decoded: Record<string, FixtureLiveDmx> = {};
      if (isActive && uMap.size > 0) {
        for (const fix of showfileFixturesRef.current) {
          const val = decodeFixtureDmx(fix, uMap, -1);
          if (val) {
            decoded[getFixtureKey(fix)] = val;
          }
        }
      }
      setLiveDmx((prev) => {
        if (prev.active !== isActive) {
          return { active: isActive, fixtures: decoded };
        }
        const prevKeys = Object.keys(prev.fixtures);
        const nextKeys = Object.keys(decoded);
        if (prevKeys.length !== nextKeys.length) {
          return { active: isActive, fixtures: decoded };
        }
        for (const k of nextKeys) {
          const a = prev.fixtures[k];
          const b = decoded[k];
          if (
            !a ||
            a.dim !== b.dim ||
            a.pan !== b.pan ||
            a.tilt !== b.tilt ||
            a.color !== b.color
          ) {
            return { active: isActive, fixtures: decoded };
          }
          const aAttrs = a.attrs;
          const bAttrs = b.attrs;
          if (aAttrs || bAttrs) {
            const aKeys = aAttrs ? Object.keys(aAttrs) : [];
            const bKeys = bAttrs ? Object.keys(bAttrs) : [];
            if (aKeys.length !== bKeys.length) {
              return { active: isActive, fixtures: decoded };
            }
            for (const ak of bKeys) {
              if (!aAttrs || aAttrs[ak] !== bAttrs?.[ak]) {
                return { active: isActive, fixtures: decoded };
              }
            }
          }
        }
        return prev;
      });

      // Anti-jitter live Pan/Tilt sync (active Next/Prev fixture, or first selected fixture)
      const focusedKey =
        activeFixtureKeyRef.current ?? selectedFixtureKeysRef.current[0] ?? null;
      if (isActive && focusedKey && decoded[focusedKey]) {
        const focusedFix = showfileFixturesRef.current.find(
          (f) => getFixtureKey(f) === focusedKey,
        );
        applyLivePanTiltToControls(focusedFix, decoded[focusedKey]);
      }
    };

    redecodeLiveDmxRef.current = () => {
      applyDecodedDmx(dmxActiveRef.current);
    };

    const source = new EventSource("/api/dmx/stream");
    source.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data) as {
          active?: boolean;
          universes?: Record<string, string>;
        };
        const uMap = dmxUniversesRef.current;
        if (msg.universes) {
          for (const [uniKey, b64] of Object.entries(msg.universes)) {
            const uNum = Number(uniKey);
            if (Number.isInteger(uNum) && typeof b64 === "string") {
              uMap.set(uNum, decodeBase64(b64));
            }
          }
        }
        const isActive = Boolean(msg.active);
        dmxActiveRef.current = isActive;
        // Keep uMap fresh while screen is off/hidden; skip React re-renders until visible.
        if (document.visibilityState === "hidden") return;
        applyDecodedDmx(isActive);
      } catch {
        // ignore malformed SSE chunk
      }
    };
    source.onerror = () => {
      dmxActiveRef.current = false;
      setLiveDmx((prev) => (prev.active ? { ...prev, active: false } : prev));
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        applyDecodedDmx(dmxActiveRef.current);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      source.close();
    };
  }, [applyLivePanTiltToControls]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          SHOWFILE_STORAGE_KEY,
          JSON.stringify(showfile),
        );
      } catch {
        // ignore storage quota
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [showfile]);

  const coalescerRef = useRef<MultiNodeCoalescer<FullSurfaceDispatchEvent> | null>(
    null,
  );
  const deltaAccRef = useRef<
    DeltaAccumulator<{ label: string; attrName: string }> | null
  >(null);
  // Prevent lag backlog over slow Wi-Fi: at most 1 HTTP request in flight per attribute;
  // additional deltas accumulate and flush immediately once the previous request completes.
  const inFlightAttrRef = useRef<Set<string>>(new Set());
  const pendingAttrDeltaRef = useRef<
    Map<string, { label: string; attrName: string; delta: number }>
  >(new Map());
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
    const pendingDeltas = pendingAttrDeltaRef.current;
    const inFlightAttrs = inFlightAttrRef.current;
    coalescerRef.current = coalescer;
    deltaAccRef.current = deltaAcc;
    return () => {
      coalescer.clearAll();
      deltaAcc.clearAll();
      pendingDeltas.clear();
      inFlightAttrs.clear();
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
      if (e.key === "Escape" && storeDialog) {
        setStoreDialog(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [storeDialog]);

  const markProgrammerActive = useCallback(() => {
    const targets = activeFixtureKey ? [activeFixtureKey] : selectedFixtureKeys;
    if (targets.length === 0) return;
    setProgrammerActiveKeys((prev) => {
      const set = new Set(prev);
      let changed = false;
      for (const k of targets) {
        if (!set.has(k)) {
          set.add(k);
          changed = true;
        }
      }
      return changed ? Array.from(set) : prev;
    });
  }, [activeFixtureKey, selectedFixtureKeys]);

  const sendImmediate = useCallback(
    async (name: string, cmd: string, toggleKey?: string): Promise<boolean> => {
      if (isRealConnected && !luaAllowed && /^\s*Lua\b/i.test(cmd)) {
        localStatusRef.current?.(
          name,
          "Akun Telnet ini tidak memiliki izin Lua untuk menjalankan tombol hardkey tersebut.",
          true,
        );
        return false;
      }

      let effectiveName = name;
      let effectiveCmd = cmd;
      if (maShift) {
        setMaShift(false);
        if (cmd === "Clear") {
          effectiveName = "MA+Clear (ClearAll)";
          effectiveCmd = "ClearAll";
        } else if (cmd === "At Full") {
          effectiveName = "MA+Full (At 100)";
          effectiveCmd = "At 100";
        }
      }

      const resetLocalDeltas = () => {
        setAttrOffsets({});
        deltaAccRef.current?.clearAll();
        pendingAttrDeltaRef.current.clear();
      };

      if (toggleKey?.startsWith("group-")) {
        const gNum = Number(toggleKey.slice(6));
        if (Number.isFinite(gNum)) {
          setActiveGroupId(gNum);
          const grp = showfile.groups.find((g) => g.id === gNum);
          if (grp?.fixtureKeys?.length) {
            setSelectedFixtureKeys(grp.fixtureKeys);
            setActiveFixtureKey(null);
            if (liveDmx.active && liveDmx.fixtures[grp.fixtureKeys[0]]) {
              const focusedFix =
                (showfile.layouts[0]?.fixtures ?? []).find(
                  (f) => getFixtureKey(f) === grp.fixtureKeys![0],
                ) ??
                (showfile.patchFixtures ?? []).find(
                  (f) => getFixtureKey(f) === grp.fixtureKeys![0],
                );
              applyLivePanTiltToControls(
                focusedFix,
                liveDmx.fixtures[grp.fixtureKeys[0]],
              );
            }
          }
        }
        resetLocalDeltas();
      } else if (toggleKey) {
        setActiveToggles((prev) => ({
          ...prev,
          [toggleKey]: !prev[toggleKey],
        }));
      }

      if (effectiveCmd === "ClearAll") {
        setSelectedFixtureKeys([]);
        setActiveFixtureKey(null);
        setProgrammerActiveKeys([]);
        setActiveGroupId(null);
        setAlignMode(0);
        setPanTilt((prev) => ({ ...prev, pan: 0, tilt: 0 }));
        setEncoderValues({
          "enc-1": 0.5,
          "enc-2": 0.5,
          "enc-3": 0.5,
          "enc-4": 0.5,
          pan: 0.5,
          tilt: 0.5,
        });
        setEncoderResetNonce((n) => n + 1);
        resetLocalDeltas();
      } else if (effectiveCmd === "Clear") {
        if (selectedFixtureKeys.length > 0 || activeFixtureKey !== null) {
          setSelectedFixtureKeys([]);
          setActiveFixtureKey(null);
          setActiveGroupId(null);
        }
        setProgrammerActiveKeys([]);
        setAlignMode(0);
        setPanTilt((prev) => ({ ...prev, pan: 0, tilt: 0 }));
        setEncoderValues({
          "enc-1": 0.5,
          "enc-2": 0.5,
          "enc-3": 0.5,
          "enc-4": 0.5,
          pan: 0.5,
          tilt: 0.5,
        });
        setEncoderResetNonce((n) => n + 1);
        resetLocalDeltas();
      } else if (
        /^\s*(Store|Update)\s+Preset\b/i.test(effectiveCmd)
      ) {
        setProgrammerActiveKeys([]);
      } else if (
        /^\s*(At\s+Full|At\s+100|At\s+Preset\b|Attribute\b)/i.test(effectiveCmd)
      ) {
        markProgrammerActive();
        if (/^\s*At\s+Preset\b/i.test(effectiveCmd)) {
          resetLocalDeltas();
        }
      } else if (/^\s*Selfix\s+Preset\s+2\.(\d+)/i.test(effectiveCmd)) {
        const m = effectiveCmd.match(/^\s*Selfix\s+Preset\s+2\.(\d+)/i);
        const presetId = m ? Number(m[1]) : 0;
        const preset = showfile.positionPresets.find((p) => p.id === presetId);
        if (preset?.fixtureKeys?.length) {
          setSelectedFixtureKeys(preset.fixtureKeys);
          setActiveFixtureKey(null);
          if (liveDmx.active && liveDmx.fixtures[preset.fixtureKeys[0]]) {
            const focusedFix =
              (showfile.layouts[0]?.fixtures ?? []).find(
                (f) => getFixtureKey(f) === preset.fixtureKeys![0],
              ) ??
              (showfile.patchFixtures ?? []).find(
                (f) => getFixtureKey(f) === preset.fixtureKeys![0],
              );
            applyLivePanTiltToControls(
              focusedFix,
              liveDmx.fixtures[preset.fixtureKeys[0]],
            );
          }
        }
        resetLocalDeltas();
      } else if (
        effectiveCmd === "Previous" ||
        effectiveCmd === "Next" ||
        /^\s*(Fixture\b|Channel\b)/i.test(effectiveCmd)
      ) {
        resetLocalDeltas();
      }

      const result = await dispatchRef.current({
        nodeId: toggleKey ?? `btn-${effectiveName}`,
        controlName: effectiveName,
        telnetCommand: effectiveCmd,
      });
      return result !== false;
    },
    [
      isRealConnected,
      luaAllowed,
      maShift,
      selectedFixtureKeys.length,
      activeFixtureKey,
      markProgrammerActive,
      showfile.groups,
      showfile.positionPresets,
      showfile.layouts,
      showfile.patchFixtures,
      liveDmx,
      applyLivePanTiltToControls,
    ],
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

  const emitAttrDelta = useCallback(
    (attrName: string, label: string, deltaUnits: number) => {
      const sendNext = (nextAttr: string, nextLabel: string, nextDelta: number) => {
        const key = `attr:${nextAttr}`;
        if (inFlightAttrRef.current.has(key)) {
          const existing = pendingAttrDeltaRef.current.get(key);
          pendingAttrDeltaRef.current.set(key, {
            label: nextLabel,
            attrName: nextAttr,
            delta: (existing?.delta ?? 0) + nextDelta,
          });
          return;
        }

        const cmd = formatMa2RelativeAttributeCommand(nextAttr, nextDelta);
        if (!cmd) return;

        inFlightAttrRef.current.add(key);
        const result = dispatchRef.current({
          nodeId: `attr-${nextAttr}`,
          controlName: nextLabel,
          telnetCommand: cmd,
        });

        const flushNext = () => {
          inFlightAttrRef.current.delete(key);
          const queued = pendingAttrDeltaRef.current.get(key);
          if (queued) {
            pendingAttrDeltaRef.current.delete(key);
            sendNext(queued.attrName, queued.label, queued.delta);
          }
        };

        if (result && typeof (result as Promise<boolean>).finally === "function") {
          void (result as Promise<boolean>).finally(flushNext);
        } else {
          flushNext();
        }
      };

      sendNext(attrName, label, deltaUnits);
    },
    [],
  );

  const applySyncedShowfileData = useCallback(
    (data: Record<string, unknown>, labelPrefix = "Sync") => {
      const fetchedFixtures = (data.fixtures ?? []) as RigFixture[];
      const fetchedPatchFixtures = Array.isArray(data.patchFixtures)
        ? (data.patchFixtures as RigFixture[])
        : undefined;
      const textFixtures = (data.textFixtures ?? []) as Array<{
        id: number;
        name: string;
      }>;
      const fetchedGroups = (data.groups ?? []) as Array<{
        id: number;
        name: string;
        fixtureKeys?: string[];
      }>;
      const fetchedPresets = (data.presets ?? []) as Array<{
        id: number;
        name: string;
        fixtureKeys?: string[];
        values?: Record<string, Record<string, number>>;
      }>;
      const fetchedPresetsByTab =
        data.presetsByTab && typeof data.presetsByTab === "object"
          ? (data.presetsByTab as Record<
              string,
              Array<{
                id: number;
                name: string;
                fixtureKeys?: string[];
                values?: Record<string, Record<string, number>>;
              }>
            >)
          : undefined;
      const fetchedEncoderResolutions =
        data.encoderResolutions && typeof data.encoderResolutions === "object"
          ? (data.encoderResolutions as Record<string, Ma2EncoderResolution>)
          : undefined;
      const fetchedLayouts = (data.layouts ?? []) as Array<{
        id: number;
        name: string;
        aspectRatio?: number;
        fixtures?: RigFixture[];
        texts?: Array<{ text: string; x: number; y: number }>;
      }>;
      const nextShowfileName =
        typeof data.showfileName === "string" && data.showfileName.trim()
          ? data.showfileName.trim()
          : undefined;
      const presetsOk =
        typeof data.presetsOk === "boolean"
          ? data.presetsOk
          : fetchedPresets.length > 0;
      const groupsOk =
        typeof data.groupsOk === "boolean"
          ? data.groupsOk
          : fetchedGroups.length > 0;
      const layoutsOk =
        typeof data.layoutsOk === "boolean"
          ? data.layoutsOk
          : fetchedLayouts.length > 0 || fetchedFixtures.length > 0;

      setShowfile((prev) => {
        const showChanged = Boolean(
          nextShowfileName &&
            prev.showfileName &&
            nextShowfileName !== prev.showfileName,
        );
        if (showChanged) {
          setSelectedFixtureKeys([]);
          setActiveFixtureKey(null);
          setProgrammerActiveKeys([]);
          setActiveGroupId(null);
          setAttrOffsets({});
        }
        if (fetchedEncoderResolutions) {
          setAttrResolutions((curr) =>
            showChanged
              ? { ...fetchedEncoderResolutions }
              : { ...curr, ...fetchedEncoderResolutions },
          );
        }

        // Replace on confirmed success (even if empty on a new showfile); preserve on timeout/error
        let nextPresets: ShowfileData["positionPresets"];
        if (presetsOk || showChanged || prev.source === "default") {
          const syncedPresetMap = new Map(
            createEmptyPositionPresets(120).map((p) => [p.id, p]),
          );
          for (const fp of fetchedPresets) {
            syncedPresetMap.set(fp.id, {
              id: fp.id,
              name: fp.name,
              occupied: true,
              mode: "Selective",
              ...(fp.fixtureKeys?.length ? { fixtureKeys: fp.fixtureKeys } : {}),
              ...(fp.values ? { values: fp.values } : {}),
            });
          }
          nextPresets = Array.from(syncedPresetMap.values()).sort(
            (a, b) => a.id - b.id,
          );
        } else {
          nextPresets = prev.positionPresets;
        }

        const nextGroups =
          groupsOk || showChanged || prev.source === "default"
            ? fetchedGroups
            : prev.groups;

        const existingPositions = new Map(
          (showChanged ? [] : (prev.layouts[0]?.fixtures ?? [])).map((f) => [
            getFixtureKey(f),
            f,
          ]),
        );

        const layoutsWithFixtures = fetchedLayouts.filter((l) =>
          Array.isArray(l.fixtures),
        );

        let nextLayouts: ShowfileData["layouts"];
        if (layoutsWithFixtures.length > 0) {
          nextLayouts = layoutsWithFixtures.map((l) => ({
            id: l.id,
            name: l.name,
            aspectRatio: l.aspectRatio,
            fixtures: l.fixtures ?? [],
            texts: l.texts ?? [],
          }));
          if (
            nextLayouts[0]?.fixtures.length === 0 &&
            nextLayouts.some((l) => l.fixtures.length > 0)
          ) {
            const nonEmptyIdx = nextLayouts.findIndex(
              (l) => l.fixtures.length > 0,
            );
            const [firstPopulated] = nextLayouts.splice(nonEmptyIdx, 1);
            nextLayouts.unshift(firstPopulated);
          }
        } else if (layoutsOk || showChanged) {
          let syncedFixtures: RigFixture[];
          if (fetchedFixtures.length > 0) {
            syncedFixtures = fetchedFixtures;
          } else if (textFixtures.length > 0) {
            syncedFixtures = textFixtures.map((ff, idx) => {
              const existing = existingPositions.get(`fixture:${ff.id}`);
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
            syncedFixtures = showChanged ? [] : (prev.layouts[0]?.fixtures ?? []);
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
        } else {
          nextLayouts = prev.layouts;
        }

        const nextPresetsByTab: ShowfileData["presetsByTab"] = fetchedPresetsByTab
          ? Object.fromEntries(
              Object.entries(fetchedPresetsByTab).map(([tab, list]) => [
                tab,
                list.map((fp) => ({
                  id: fp.id,
                  name: fp.name,
                  occupied: true,
                  mode: "Selective" as const,
                  ...(fp.fixtureKeys?.length ? { fixtureKeys: fp.fixtureKeys } : {}),
                  ...(fp.values ? { values: fp.values } : {}),
                })),
              ]),
            )
          : showChanged
            ? undefined
            : prev.presetsByTab;

        return {
          source: "telnet",
          showfileName: nextShowfileName ?? prev.showfileName,
          syncedAt: new Date().toLocaleTimeString("id-ID", { hour12: false }),
          layouts: nextLayouts,
          encoderResolutions:
            fetchedEncoderResolutions ??
            (showChanged ? undefined : prev.encoderResolutions),
          patchFixtures:
            fetchedPatchFixtures !== undefined
              ? fetchedPatchFixtures
              : showChanged
                ? []
                : prev.patchFixtures,
          groups: nextGroups,
          positionPresets: nextPresets,
          presetsByTab: nextPresetsByTab,
        };
      });

      const fixCount = fetchedFixtures.length || textFixtures.length;
      localStatusRef.current?.(
        "Sync Showfile MA2",
        `${labelPrefix}${nextShowfileName ? ` ${nextShowfileName}` : ""} (${String(data.syncMode ?? "telnet")}): ${fixCount} Fix, ${fetchedGroups.length} Grp, ${fetchedPresets.length} Pos`,
      );
    },
    [],
  );

  const handleSyncFromTelnet = useCallback(async () => {
    setIsSyncing(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 60_000);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiToken) {
        headers["Authorization"] = `Bearer ${apiToken}`;
      }
      const res = await fetch("/api/telnet", {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "sync" }),
        signal: controller.signal,
      });
      if (res.status === 401) {
        onAuthRequired?.();
        localStatusRef.current?.(
          "Sync Showfile",
          "Token API diperlukan — buka menu Koneksi untuk memasukkan VMA2_API_TOKEN.",
          true,
        );
        return;
      }
      if (!res.ok) {
        localStatusRef.current?.(
          "Sync Showfile",
          `Server mengembalikan status HTTP ${res.status}.`,
          true,
        );
        return;
      }
      const rawText = await res.text();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        localStatusRef.current?.(
          "Sync Showfile",
          "Respons server bukan JSON valid.",
          true,
        );
        return;
      }
      if (!data.ok) {
        localStatusRef.current?.(
          "Sync Showfile",
          typeof data.errorMessage === "string"
            ? data.errorMessage
            : "Sync gagal — pastikan Telnet Real terhubung",
          true,
        );
        return;
      }

      applySyncedShowfileData(data, "Sync");
    } catch (err) {
      localStatusRef.current?.(
        "Sync Showfile",
        err instanceof Error && err.name === "AbortError"
          ? "Sync Timeout (60s) — periksa koneksi grandMA2."
          : `Sync Error: ${err instanceof Error ? err.message : "Network error"}`,
        true,
      );
    } finally {
      window.clearTimeout(timeoutId);
      setIsSyncing(false);
    }
  }, [apiToken, onAuthRequired, applySyncedShowfileData]);

  // Prefer instant server-cached showfile (GET /api/showfile) on connect/load so new
  // phones/tablets never trigger duplicate XML exports on grandMA2.
  const autoSyncedOnConnectRef = useRef(false);
  useEffect(() => {
    if (!isRealConnected) {
      autoSyncedOnConnectRef.current = false;
      return;
    }
    if (autoSyncedOnConnectRef.current) return;
    autoSyncedOnConnectRef.current = true;
    let cancelled = false;

    const loadFromServerCacheOrSync = async () => {
      const headers: Record<string, string> = {};
      if (apiToken) headers["Authorization"] = `Bearer ${apiToken}`;
      for (let attempt = 0; attempt < 16; attempt += 1) {
        if (cancelled) return;
        try {
          const res = await fetch("/api/showfile", { headers });
          if (res.status === 401) {
            onAuthRequired?.();
            return;
          }
          if (!res.ok) break;
          const payload = (await res.json()) as {
            ok?: boolean;
            available?: boolean;
            syncing?: boolean;
            version?: number;
            buildId?: string | null;
            showfile?: Record<string, unknown> | null;
          };
          if (cancelled) return;
          if (payload.buildId) {
            if (!initialBuildIdRef.current) {
              initialBuildIdRef.current = payload.buildId;
            } else if (initialBuildIdRef.current !== payload.buildId) {
              setServerUpdateAvailable(true);
            }
          }
          if (typeof payload.version === "number") {
            showfileVersionRef.current = payload.version;
          }
          if (payload.available && payload.showfile) {
            applySyncedShowfileData(payload.showfile, "Cached");
            return;
          }
          if (payload.syncing) {
            await new Promise((r) => window.setTimeout(r, 900));
            continue;
          }
          break;
        } catch {
          break;
        }
      }
      if (!cancelled) {
        setShowfile((prev) =>
          prev.source === "default" ? createEmptyShowfileData() : prev,
        );
        void handleSyncFromTelnet();
      }
    };

    void loadFromServerCacheOrSync();
    return () => {
      cancelled = true;
    };
  }, [isRealConnected, apiToken, onAuthRequired, applySyncedShowfileData, handleSyncFromTelnet]);

  // Lightweight meta check (every 30s & on tab focus): detects server build updates
  // and auto-applies new showfile cache if the operator switched showfile on grandMA2.
  useEffect(() => {
    if (!isRealConnected) return;
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (apiToken) headers["Authorization"] = `Bearer ${apiToken}`;

    const checkMeta = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/showfile?meta=1", { headers });
        if (!res.ok || cancelled) return;
        const meta = (await res.json()) as {
          available?: boolean;
          version?: number;
          buildId?: string | null;
        };
        if (cancelled) return;
        if (meta.buildId) {
          if (!initialBuildIdRef.current) {
            initialBuildIdRef.current = meta.buildId;
          } else if (initialBuildIdRef.current !== meta.buildId) {
            setServerUpdateAvailable(true);
          }
        }
        if (
          meta.available &&
          typeof meta.version === "number" &&
          meta.version > showfileVersionRef.current
        ) {
          const fullRes = await fetch("/api/showfile", { headers });
          if (!fullRes.ok || cancelled) return;
          const full = (await fullRes.json()) as {
            version?: number;
            showfile?: Record<string, unknown> | null;
          };
          if (cancelled) return;
          if (typeof full.version === "number") {
            showfileVersionRef.current = full.version;
          }
          if (full.showfile) {
            applySyncedShowfileData(full.showfile, "Auto-Resync");
          }
        }
      } catch {
        // ignore transient network failure
      }
    };

    const intervalId = window.setInterval(() => void checkMeta(), 30_000);
    const onVis = () => {
      if (document.visibilityState === "visible") void checkMeta();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [isRealConnected, apiToken, applySyncedShowfileData]);

  const handleOpenStoreDialog = useCallback(
    (presetId: number, mode: StoreDialogActionMode) => {
      const preset = showfile.positionPresets.find((p) => p.id === presetId);
      const nextEmpty =
        showfile.positionPresets.find((p) => !p.occupied)?.id ?? presetId + 1;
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

  const handleSetSelectedFixtureKeys = useCallback(
    (keys: string[]) => {
      setSelectedFixtureKeys(keys);
      const nextActive =
        activeFixtureKey && keys.includes(activeFixtureKey)
          ? activeFixtureKey
          : null;
      setActiveFixtureKey(nextActive);
      const focusedKey = nextActive ?? keys[0] ?? null;
      if (liveDmx.active && focusedKey && liveDmx.fixtures[focusedKey]) {
        const focusedFix =
          (showfile.layouts[0]?.fixtures ?? []).find(
            (f) => getFixtureKey(f) === focusedKey,
          ) ??
          (showfile.patchFixtures ?? []).find(
            (f) => getFixtureKey(f) === focusedKey,
          );
        applyLivePanTiltToControls(focusedFix, liveDmx.fixtures[focusedKey]);
      }
    },
    [
      activeFixtureKey,
      liveDmx,
      showfile.layouts,
      showfile.patchFixtures,
      applyLivePanTiltToControls,
    ],
  );

  const handleStepSelection = useCallback(
    (direction: 1 | -1) => {
      const fixturesList = showfile.layouts[0]?.fixtures ?? [];
      const isMultiPool = selectedFixtureKeys.length > 1;
      const pool = isMultiPool
        ? selectedFixtureKeys
        : [...fixturesList]
            .sort((a, b) =>
              (a.kind ?? "fixture") !== (b.kind ?? "fixture")
                ? (a.kind ?? "fixture").localeCompare(b.kind ?? "fixture")
                : a.id - b.id,
            )
            .map((f) => `${f.kind ?? "fixture"}:${f.id}`);
      if (pool.length > 0) {
        // When 0 or 1 fixture is selected, grandMA2 Next/Prev steps through all fixtures
        // starting from that single fixture (instead of getting stuck on length === 1).
        const anchorKey =
          activeFixtureKey ??
          (!isMultiPool && selectedFixtureKeys.length === 1
            ? selectedFixtureKeys[0]
            : null);
        const currentIdx = anchorKey ? pool.indexOf(anchorKey) : -1;
        const nextIdx =
          currentIdx === -1
            ? direction > 0
              ? 0
              : pool.length - 1
            : (currentIdx + direction + pool.length) % pool.length;
        const nextKey = pool[nextIdx];
        setActiveFixtureKey(nextKey);
        if (!isMultiPool) {
          setSelectedFixtureKeys([nextKey]);
        }
        if (liveDmx.active && liveDmx.fixtures[nextKey]) {
          const focusedFix = fixturesList.find(
            (f) => getFixtureKey(f) === nextKey,
          );
          applyLivePanTiltToControls(focusedFix, liveDmx.fixtures[nextKey]);
        }
      }
      void sendImmediate(
        direction > 0 ? "Next" : "Prev",
        direction > 0 ? "Next" : "Previous",
      );
    },
    [
      selectedFixtureKeys,
      showfile.layouts,
      activeFixtureKey,
      liveDmx,
      applyLivePanTiltToControls,
      sendImmediate,
    ],
  );

  const ctrl: Ma2ConsoleController = {
    locked,
    maShift,
    onToggleMaShift: () => setMaShift((v) => !v),
    precision,
    attrResolutions,
    onChangePrecision: (next, targetAttrs) => {
      const ma2Label =
        next === "fine" ? "Fine" : next === "ultra" ? "Ultra" : "Normal";
      setPrecision(next);
      const attrsToUpdate =
        targetAttrs && targetAttrs.length > 0 ? targetAttrs : [];
      if (attrsToUpdate.length > 0) {
        setAttrResolutions((prev) => {
          const updated = { ...prev };
          for (const a of attrsToUpdate) {
            updated[a.toUpperCase()] = next;
          }
          return updated;
        });
        for (const a of attrsToUpdate) {
          void sendImmediate(
            `${a} → ${ma2Label}`,
            `Assign Attribute "${a}" /EncoderResolution=${ma2Label}`,
          );
        }
      }
    },
    onSetAttrResolution: (attrName, mode) => {
      const ma2Label =
        mode === "fine" ? "Fine" : mode === "ultra" ? "Ultra" : "Normal";
      setAttrResolutions((prev) => ({
        ...prev,
        [attrName.toUpperCase()]: mode,
      }));
      void sendImmediate(
        `${attrName} → ${ma2Label}`,
        `Assign Attribute "${attrName}" /EncoderResolution=${ma2Label}`,
      );
    },
    alignMode,
    onCycleAlign: () => {
      const next = (alignMode + 1) % 5;
      const cmds = [
        { label: "Align Off", cmd: "Align Off" },
        { label: "Align <", cmd: 'Align "<"' },
        { label: "Align >", cmd: 'Align ">"' },
        { label: "Align ><", cmd: 'Align "><"' },
        { label: "Align <>", cmd: 'Align "<>"' },
      ];
      setAlignMode(next);
      void sendImmediate(cmds[next].label, cmds[next].cmd);
    },
    presetType,
    onSelectPresetType: (preset) => {
      setPresetType(preset);
      void sendImmediate(`PresetType ${preset}`, `PresetType "${preset}"`);
    },
    activeToggles,
    encoderValues,
    panTilt,
    onPanTiltMove: (nextPan, nextTilt) => {
      lastManualPosEditMsRef.current = Date.now();
      markProgrammerActive();
      setPanTilt((prev) => ({
        ...prev,
        pan: nextPan,
        tilt: nextTilt,
      }));
      setEncoderValues((prev) => ({
        ...prev,
        pan: (nextPan + 1) / 2,
        tilt: (nextTilt + 1) / 2,
        ...(presetType === "POSITION"
          ? { "enc-1": (nextPan + 1) / 2, "enc-2": (nextTilt + 1) / 2 }
          : {}),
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
      lastManualPosEditMsRef.current = Date.now();
      markProgrammerActive();
      const signedDx = dxNorm * (panTilt.panInverted ? -1 : 1);
      const signedDy = dyNorm * (panTilt.tiltInverted ? -1 : 1);
      const deltaPanDeg = signedDx * 135;
      const deltaTiltDeg = signedDy * 90;

      setPanTilt((prev) => ({
        ...prev,
        pan: Math.max(-1, Math.min(1, prev.pan + dxNorm)),
        tilt: Math.max(-1, Math.min(1, prev.tilt + dyNorm)),
      }));
      setEncoderValues((prev) => {
        const nextPanEnc = (((prev.pan ?? 0.5) + dxNorm / 2) % 1 + 1) % 1;
        const nextTiltEnc = (((prev.tilt ?? 0.5) + dyNorm / 2) % 1 + 1) % 1;
        return {
          ...prev,
          pan: nextPanEnc,
          tilt: nextTiltEnc,
          ...(presetType === "POSITION"
            ? { "enc-1": nextPanEnc, "enc-2": nextTiltEnc }
            : {}),
        };
      });

      if (Math.abs(deltaPanDeg) >= 0.01) {
        setAttrOffsets((prev) => ({
          ...prev,
          Pan: Math.round(((prev.Pan ?? 0) + deltaPanDeg) * 100) / 100,
        }));
        deltaAccRef.current?.push(
          "attr:Pan",
          deltaPanDeg,
          { label: "Pan", attrName: "Pan" },
          (sumDelta, meta) => {
            emitAttrDelta(meta.attrName, meta.label, sumDelta);
          },
        );
      }
      if (Math.abs(deltaTiltDeg) >= 0.01) {
        setAttrOffsets((prev) => ({
          ...prev,
          Tilt: Math.round(((prev.Tilt ?? 0) + deltaTiltDeg) * 100) / 100,
        }));
        deltaAccRef.current?.push(
          "attr:Tilt",
          deltaTiltDeg,
          { label: "Tilt", attrName: "Tilt" },
          (sumDelta, meta) => {
            emitAttrDelta(meta.attrName, meta.label, sumDelta);
          },
        );
      }
    },
    onPanTiltReset: () => {
      lastManualPosEditMsRef.current = Date.now();
      setPanTilt((prev) => ({ ...prev, pan: 0, tilt: 0 }));
      setEncoderValues((prev) => ({
        ...prev,
        pan: 0.5,
        tilt: 0.5,
        ...(presetType === "POSITION" ? { "enc-1": 0.5, "enc-2": 0.5 } : {}),
      }));
      setAttrOffsets((prev) => ({ ...prev, Pan: 0, Tilt: 0 }));
      void sendImmediate("Reset Pan", `Attribute "Pan" At 0`);
      void sendImmediate("Reset Tilt", `Attribute "Tilt" At 0`);
    },
    onTogglePanLock: () =>
      setPanTilt((prev) => ({ ...prev, panLocked: !prev.panLocked })),
    onToggleTiltLock: () =>
      setPanTilt((prev) => ({ ...prev, tiltLocked: !prev.tiltLocked })),
    onTogglePanInvert: () =>
      setPanTilt((prev) => ({ ...prev, panInverted: !prev.panInverted })),
    onToggleTiltInvert: () =>
      setPanTilt((prev) => ({ ...prev, tiltInverted: !prev.tiltInverted })),
    onEncoderStep: (key, label, attrName, deltaNorm, nextVal) => {
      markProgrammerActive();
      const lowerAttr = attrName.toLowerCase();
      const isPan = lowerAttr === "pan";
      const isTilt = lowerAttr === "tilt";
      const offsetKey = isPan ? "Pan" : isTilt ? "Tilt" : attrName.toUpperCase();
      if (isPan || isTilt) {
        lastManualPosEditMsRef.current = Date.now();
      }
      setEncoderValues((prev) => ({
        ...prev,
        [key]: nextVal,
        ...(isPan ? { pan: nextVal } : {}),
        ...(isTilt ? { tilt: nextVal } : {}),
      }));
      const effectiveRes =
        attrResolutions[attrName.toUpperCase()] ?? precision;
      const clicks = deltaNorm * MA2_ENCODER_CLICKS_PER_REV;
      const deltaUnits = clicks * getMa2EncoderClickUnits(attrName, effectiveRes);
      setAttrOffsets((prev) => ({
        ...prev,
        [offsetKey]: Math.round(
          clampEncoderValue(attrName, (prev[offsetKey] ?? 0) + deltaUnits) * 100,
        ) / 100,
      }));
      if (isPan || isTilt) {
        setPanTilt((prev) => ({
          ...prev,
          ...(isPan
            ? { pan: Math.max(-1, Math.min(1, prev.pan + deltaNorm * 2)) }
            : { tilt: Math.max(-1, Math.min(1, prev.tilt + deltaNorm * 2)) }),
        }));
      }
      deltaAccRef.current?.push(
        `attr:${offsetKey}`,
        deltaUnits,
        { label, attrName },
        (sumDelta, meta) => {
          emitAttrDelta(meta.attrName, meta.label, sumDelta);
        },
      );
    },
    onEncoderReset: (key, label, attrName) => {
      const lowerAttr = attrName.toLowerCase();
      const isPan = lowerAttr === "pan";
      const isTilt = lowerAttr === "tilt";
      const offsetKey = isPan ? "Pan" : isTilt ? "Tilt" : attrName.toUpperCase();
      const attrKey = `attr:${offsetKey}`;
      pendingAttrDeltaRef.current.delete(attrKey);
      deltaAccRef.current?.clearKey(attrKey);
      setAttrOffsets((prev) => ({ ...prev, [offsetKey]: 0 }));
      setEncoderValues((prev) => ({
        ...prev,
        [key]: 0.5,
        ...(isPan ? { pan: 0.5, ...(presetType === "POSITION" ? { "enc-1": 0.5 } : {}) } : {}),
        ...(isTilt ? { tilt: 0.5, ...(presetType === "POSITION" ? { "enc-2": 0.5 } : {}) } : {}),
      }));
      if (isPan) {
        setPanTilt((prev) => ({ ...prev, pan: 0 }));
      } else if (isTilt) {
        setPanTilt((prev) => ({ ...prev, tilt: 0 }));
      }
      void sendImmediate(`Reset ${label}`, `Attribute "${attrName}" At 0`);
    },
    onImmediateCommand: sendImmediate,
    onTokenKey: onAppendToken,
    onExecuteBuffer,
    onSelectPage: selectPage,
    showfile,
    selectedFixtureKeys,
    activeFixtureKey,
    programmerActiveKeys,
    onStepSelection: handleStepSelection,
    activeGroupId,
    luaAllowed,
    attrOffsets,
    encoderResetNonce,
    liveDmx,
  };

  return (
    <div className="ma2-app-shell flex w-full flex-col bg-black">
      {serverUpdateAvailable ? (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full shrink-0 cursor-pointer border-b border-[#fde047] bg-[#facc15] px-3 py-1 text-center text-xs font-semibold text-black hover:bg-[#fde047]"
        >
          Versi server baru tersedia — Tap untuk Reload
        </button>
      ) : null}
      {/* Compact single-row mobile nav (< 768px portrait HP) */}
      <Ma2MobileNav
        activePage={activePage}
        onSelectPage={selectPage}
        statusTone={statusTone}
        statusLabel={statusLabel}
        artnetActive={liveDmx.active}
        onOpenSettings={onOpenSettings}
        locked={locked}
        onToggleLock={onToggleLock}
      />

      <div className="ma2-stage-outer safe-px safe-pb flex flex-1 min-h-0 w-full items-stretch md:items-center justify-center bg-black py-1 md:py-2">
        <div
          className={`ma2-stage-frame mx-auto flex flex-1 min-h-0 flex-col overflow-hidden rounded-xl border bg-black p-1.5 sm:p-2 transition-colors ${
            statusTone === "offline"
              ? "border-red-500/80 shadow-[0_0_28px_rgba(239,68,68,0.2)]"
              : statusTone === "reconnecting"
                ? "border-amber-400/75 shadow-[0_0_24px_rgba(251,191,36,0.16)]"
                : statusTone === "sim"
                  ? "border-dashed border-amber-500/60 shadow-[0_0_32px_rgba(245,158,11,0.06)]"
                  : "border-[#7c4d0d] shadow-[0_0_40px_rgba(245,158,11,0.06)]"
          }`}
        >
          <div className="flex flex-1 min-h-0 gap-1.5 sm:gap-2">
            <div className="min-w-0 min-h-0 flex-1 overflow-hidden">
              {activePage === "layout-view" ? (
                <Ma2LayoutViewPage
                  ctrl={ctrl}
                  showfile={showfile}
                  selectedFixtureKeys={selectedFixtureKeys}
                  onSetSelectedFixtureKeys={handleSetSelectedFixtureKeys}
                  onSyncFromTelnet={handleSyncFromTelnet}
                  isSyncing={isSyncing}
                />
              ) : activePage === "pos-maker" ? (
                <Ma2PosMakerPage ctrl={ctrl} />
              ) : activePage === "pos-presets" ? (
                <Ma2PosPresetsPage
                  ctrl={ctrl}
                  showfile={showfile}
                  selectedFixtureKeys={selectedFixtureKeys}
                  onOpenStoreDialog={handleOpenStoreDialog}
                  onSyncFromTelnet={handleSyncFromTelnet}
                  isSyncing={isSyncing}
                  onSelectPage={selectPage}
                />
              ) : (
                <Ma2EncoderPage ctrl={ctrl} />
              )}
            </div>

            <Ma2Sidebar
              activePage={activePage}
              onSelectPage={selectPage}
              statusTone={statusTone}
              statusLabel={statusLabel}
              artnetActive={liveDmx.active}
              onOpenSettings={onOpenSettings}
              locked={locked}
              onToggleLock={onToggleLock}
            />
          </div>
        </div>
      </div>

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

            const safeLabel = sanitizeMa2QuotedText(labelName ?? "");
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

            setStoreDialog(null);
            void sendImmediate(`Store 2.${presetId} (${method})`, cmd).then(
              (ok) => {
                if (!ok && isRealConnected) return;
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
              },
            );
          }}
          onConfirmUpdate={({ presetId, method }) => {
            const flag =
              method === "add"
                ? "/addnewcontent /noconfirm"
                : "/noconfirm";
            void sendImmediate(
              `Update 2.${presetId}`,
              `Update Preset 2.${presetId} ${flag}`,
            );
            setStoreDialog(null);
          }}
          onConfirmDelete={(presetId) => {
            setStoreDialog(null);
            void sendImmediate(
              `Delete 2.${presetId}`,
              `Delete Preset 2.${presetId} /noconfirm`,
            ).then((ok) => {
              if (!ok && isRealConnected) return;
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
            });
          }}
          onConfirmLabel={(presetId, nextName) => {
            const safeName = sanitizeMa2QuotedText(nextName);
            if (!safeName) {
              setStoreDialog(null);
              return;
            }
            setStoreDialog(null);
            void sendImmediate(
              `Label 2.${presetId}`,
              `Label Preset 2.${presetId} "${safeName}"`,
            ).then((ok) => {
              if (!ok && isRealConnected) return;
              setShowfile((prev) => ({
                ...prev,
                positionPresets: prev.positionPresets.map((p) =>
                  p.id === presetId ? { ...p, name: safeName } : p,
                ),
              }));
            });
          }}
        />
      ) : null}
    </div>
  );
}
