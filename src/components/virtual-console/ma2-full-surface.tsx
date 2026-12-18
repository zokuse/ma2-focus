"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CornerDownLeft, Delete, Home, Trash2 } from "lucide-react";
import {
  Ma2ActionsButtonsPage,
  Ma2CustomPage,
  Ma2EncoderPage,
  Ma2ExecFadersPage,
  Ma2MainPage,
  Ma2MastersPage,
  Ma2PosMakerPage,
  type Ma2ConsoleController,
} from "@/components/virtual-console/ma2-pages";
import {
  Ma2Sidebar,
  type EncoderPrecision,
  type ExecBankTheme,
  type Ma2PageId,
} from "@/components/virtual-console/ma2-widgets";
import { MultiNodeCoalescer } from "@/lib/pointer-input";

export interface FullSurfaceDispatchEvent {
  nodeId: string;
  controlName: string;
  telnetCommand: string;
}

interface Ma2FullSurfaceProps {
  locked: boolean;
  onToggleLock: () => void;
  activePrompt: string;
  onDispatchCommand: (ev: FullSurfaceDispatchEvent) => void;
}

const DEFAULT_FADER_VALUES: Record<string, number> = {
  "spd-1": 0.25,
  "spd-2": 0.25,
  "grand-master": 0.92,
  // Exec 1-15 curve matching reference visual on first load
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
  // Exec 16-30 curve matching reference visual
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
  onToggleLock,
  activePrompt,
  onDispatchCommand,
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
  const [cmdTokens, setCmdTokens] = useState<string[]>([]);

  const coalescerRef = useRef<MultiNodeCoalescer<FullSurfaceDispatchEvent> | null>(
    null,
  );
  const dispatchRef = useRef(onDispatchCommand);
  useEffect(() => {
    dispatchRef.current = onDispatchCommand;
  }, [onDispatchCommand]);

  useEffect(() => {
    const coalescer = new MultiNodeCoalescer<FullSurfaceDispatchEvent>(65);
    coalescerRef.current = coalescer;
    return () => {
      coalescer.clearAll();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activePage !== "main") {
        setActivePage("main");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activePage]);

  const sendImmediate = useCallback(
    (name: string, cmd: string, toggleKey?: string) => {
      if (toggleKey) {
        setActiveToggles((prev) => ({
          ...prev,
          [toggleKey]: !prev[toggleKey],
        }));
      }
      dispatchRef.current({
        nodeId: toggleKey ?? `btn-${name}`,
        controlName: name,
        telnetCommand: cmd,
      });
    },
    [],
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

  const appendToken = useCallback((token: string) => {
    setCmdTokens((prev) => {
      if (prev.length > 0 && /^[0-9.]$/.test(token)) {
        const last = prev[prev.length - 1];
        if (/^[0-9.]+$/.test(last)) {
          if (token === "." && last.includes(".")) return prev;
          return [...prev.slice(0, -1), `${last}${token}`];
        }
      }
      return [...prev, token];
    });
  }, []);

  const backspaceToken = useCallback(() => {
    setCmdTokens((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (/^[0-9.]+$/.test(last) && last.length > 1) {
        return [...prev.slice(0, -1), last.slice(0, -1)];
      }
      return prev.slice(0, -1);
    });
  }, []);

  const executeBuffer = useCallback(() => {
    const fullCmd = cmdTokens.join(" ").trim();
    if (!fullCmd) {
      dispatchRef.current({
        nodeId: "please",
        controlName: "Please",
        telnetCommand: "Please",
      });
      return;
    }
    setCmdTokens([]);
    dispatchRef.current({
      nodeId: "cmd-buffer",
      controlName: `Command (${fullCmd})`,
      telnetCommand: fullCmd,
    });
  }, [cmdTokens]);

  const ctrl: Ma2ConsoleController = {
    locked,
    onToggleLock,
    maShift,
    onToggleMaShift: () => setMaShift((v) => !v),
    precision,
    onChangePrecision: (next) => {
      setPrecision(next);
      sendImmediate(`Precision ${next}`, `/* Precision: ${next} */`);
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
      scheduleThrottled(
        "pan-tilt-pad",
        `Pan ${panDeg}° / Tilt ${tiltDeg}°`,
        `Attribute "Pan" At ${panDeg}; Attribute "Tilt" At ${tiltDeg}`,
      );
    },
    onPanTiltReset: () => {
      setPanTilt((prev) => ({ ...prev, pan: 0, tilt: 0 }));
      setEncoderValues((prev) => ({ ...prev, pan: 0.5, tilt: 0.5 }));
      sendImmediate(
        "Reset Pan/Tilt",
        `Attribute "Pan" At 0; Attribute "Tilt" At 0`,
      );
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
      const stepSigned = deltaNorm * 100;
      const formattedDelta =
        stepSigned >= 0
          ? `+${stepSigned.toFixed(1)}`
          : stepSigned.toFixed(1);
      scheduleThrottled(
        key,
        label,
        `Attribute "${attrName}" At ${formattedDelta}`,
      );
    },
    onImmediateCommand: sendImmediate,
    onTokenKey: (token) => appendToken(token),
    onExecuteBuffer: executeBuffer,
    onSelectPage: (page) => setActivePage(page),
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Top compact page & syntax buffer bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-[#0a0b0e] px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActivePage("main")}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
              activePage === "main"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            <Home className="size-3" />
            Main
          </button>
          <span className="font-mono text-[11px] text-neutral-400">
            Fdpg {execTheme === "fixed" ? "20 (Fixed)" : faderPage} · Bnpg{" "}
            {execTheme === "fixed" ? "20" : buttonPage} · Chpg {channelPage} ·
            Screen {screenNumber} · Enc:{" "}
            <strong className="text-amber-300 uppercase">{precision}</strong>
          </span>
        </div>

        <div className="flex flex-1 items-center justify-end gap-1.5 min-w-[240px]">
          <div className="flex flex-1 max-w-md items-center gap-1.5 rounded border border-neutral-800 bg-black px-2.5 py-1 font-mono text-[11px]">
            <span className="shrink-0 text-amber-500">{activePrompt}</span>
            <span className="truncate text-neutral-100">
              {cmdTokens.length > 0
                ? cmdTokens.join(" ")
                : "Ketuk keypad / tombol untuk merangkai perintah..."}
            </span>
          </div>
          {cmdTokens.length > 0 ? (
            <>
              <button
                type="button"
                onClick={backspaceToken}
                title="Hapus token terakhir"
                className="inline-flex h-7 items-center gap-1 rounded border border-neutral-700 bg-neutral-900 px-2 text-[11px] text-neutral-300 hover:bg-neutral-800"
              >
                <Delete className="size-3" />
              </button>
              <button
                type="button"
                onClick={() => setCmdTokens([])}
                title="Kosongkan Command Buffer"
                className="inline-flex h-7 items-center gap-1 rounded border border-neutral-700 bg-neutral-900 px-2 text-[11px] text-neutral-300 hover:bg-neutral-800"
              >
                <Trash2 className="size-3" />
              </button>
              <button
                type="button"
                onClick={executeBuffer}
                className="inline-flex h-7 items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/20 px-2.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/30"
              >
                <CornerDownLeft className="size-3" />
                Please
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Tablet-like 16:10 TouchOSC Bezel Surface */}
      <div className="w-full overflow-x-auto rounded-2xl border-2 border-neutral-800 bg-black p-1.5 shadow-2xl">
        <div className="mx-auto aspect-[16/10] min-h-[420px] w-full min-w-[760px] md:min-w-0 max-w-[min(1400px,calc((100vh-235px)*1.6))] rounded-xl border border-[#7c4d0d] bg-black p-2">
          <div className="flex h-full gap-2">
            {/* Main Interactive Page Stage */}
            <div className="min-w-0 flex-1">
              {activePage === "main" ? (
                <Ma2MainPage ctrl={ctrl} />
              ) : activePage === "encoder" ? (
                <Ma2EncoderPage ctrl={ctrl} />
              ) : activePage === "exec-1-15" ? (
                <Ma2ExecFadersPage ctrl={ctrl} startExec={1} />
              ) : activePage === "exec-16-30" ? (
                <Ma2ExecFadersPage ctrl={ctrl} startExec={16} />
              ) : activePage === "actions-buttons" ? (
                <Ma2ActionsButtonsPage ctrl={ctrl} />
              ) : activePage === "pos-maker" ? (
                <Ma2PosMakerPage ctrl={ctrl} />
              ) : activePage === "masters" ? (
                <Ma2MastersPage ctrl={ctrl} />
              ) : (
                <Ma2CustomPage ctrl={ctrl} />
              )}
            </div>

            {/* Persistent Right TouchOSC Sidebar */}
            <Ma2Sidebar
              activePage={activePage}
              onSelectPage={setActivePage}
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
    </div>
  );
}
