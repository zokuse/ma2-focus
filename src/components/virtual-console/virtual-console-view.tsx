"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Grid2x2,
  Lock,
  Maximize2,
  Minimize2,
  Scan,
  Sliders,
  Unlock,
  Vibrate,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectionStatusBanner } from "@/components/virtual-console/connection-status-banner";
import {
  ExecutionLogPanel,
  type ExecutionLogEntry,
} from "@/components/virtual-console/execution-log-panel";
import { LayoutPageNav } from "@/components/virtual-console/layout-page-nav";
import {
  MOCK_CONNECTION_PROFILES,
  type TelnetConnectionState,
} from "@/lib/connection-status";
import {
  flattenLayoutControls,
  type SurfaceFitMode,
} from "@/lib/console-geometry";
import { extractLayoutPages } from "@/lib/layout-pages";
import { MOCK_CONSOLE_LAYOUTS } from "@/lib/mock-console-layout";
import { dispatchMockTelnetCommand } from "@/lib/mock-telnet-dispatcher";
import { translateTelnetErrorToPlainLanguage } from "@/lib/plain-error-messages";
import {
  TouchOscSurface,
  type ControlInteractionEvent,
  type ControlTxIndicator,
} from "@/components/virtual-console/touch-osc-surface";

export function VirtualConsoleView() {
  const [selectedLayoutId, setSelectedLayoutId] = useState(
    MOCK_CONSOLE_LAYOUTS[0].id,
  );
  const [activePageId, setActivePageId] = useState("all");
  const [selectedProfileId, setSelectedProfileId] = useState(
    MOCK_CONNECTION_PROFILES[0].id,
  );
  const [connectionState, setConnectionState] =
    useState<TelnetConnectionState>("connected");
  const [simulateError, setSimulateError] = useState(false);
  const [fitMode, setFitMode] = useState<SurfaceFitMode>("fit");
  const [showBounds, setShowBounds] = useState(false);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [scalePct, setScalePct] = useState(45);
  const [locked, setLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lastEvent, setLastEvent] = useState<ExecutionLogEntry | null>(null);
  const [history, setHistory] = useState<ExecutionLogEntry[]>([]);
  const [txIndicator, setTxIndicator] = useState<ControlTxIndicator | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const seqRef = useRef(0);
  const txClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activePageId !== "all") {
        setActivePageId("all");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (txClearTimerRef.current) {
        clearTimeout(txClearTimerRef.current);
      }
    };
  }, [activePageId]);

  const activeLayout =
    MOCK_CONSOLE_LAYOUTS.find((l) => l.id === selectedLayoutId) ??
    MOCK_CONSOLE_LAYOUTS[0];

  const activeProfile =
    MOCK_CONNECTION_PROFILES.find((p) => p.id === selectedProfileId) ??
    MOCK_CONNECTION_PROFILES[0];

  const layoutPages = useMemo(
    () => extractLayoutPages(activeLayout.root),
    [activeLayout],
  );

  const controlCount = useMemo(
    () =>
      flattenLayoutControls(activeLayout.root).filter((c) => c.interactive)
        .length,
    [activeLayout],
  );

  const handleScaleChange = useCallback((scale: number) => {
    setScalePct(Math.round(scale * 100));
  }, []);

  const handleControlInteract = useCallback(
    async (ev: ControlInteractionEvent) => {
      seqRef.current += 1;
      const curSeq = seqRef.current;
      if (txClearTimerRef.current) {
        clearTimeout(txClearTimerRef.current);
        txClearTimerRef.current = null;
      }
      setTxIndicator({
        nodeId: ev.nodeId,
        status: "SENDING",
        seq: curSeq,
      });

      const res = await dispatchMockTelnetCommand({
        connectionState,
        profile: activeProfile,
        controlKey: ev.nodeId,
        controlName: ev.controlName,
        command: ev.telnetCommand,
        rawValue: ev.value,
        simulateConsoleError: simulateError,
        translateError: translateTelnetErrorToPlainLanguage,
      });

      if (res.status === "EXECUTED") {
        setSentCount((c) => c + 1);
      }

      setTxIndicator({
        nodeId: ev.nodeId,
        status: res.status,
        seq: curSeq,
      });
      txClearTimerRef.current = setTimeout(() => {
        setTxIndicator((prev) => (prev?.seq === curSeq ? null : prev));
      }, 900);

      const item: ExecutionLogEntry = {
        id: curSeq,
        time: new Date().toLocaleTimeString("id-ID", { hour12: false }),
        controlName: ev.controlName,
        command: res.command,
        replyLine: res.replyLine,
        errorMessage: res.errorMessage,
        plainError: res.plainError,
        status: res.status,
        latencyMs: res.latencyMs,
        prompt: res.prompt,
      };
      setLastEvent(item);
      setHistory((prev) => [item, ...prev].slice(0, 25));
    },
    [connectionState, activeProfile, simulateError],
  );

  const handleSendManualCommand = useCallback(
    (command: string) => {
      void handleControlInteract({
        nodeId: "manual-cmd",
        controlName: "Command Line",
        controlType: "TEXT",
        action: "press",
        value: 1,
        telnetCommand: command,
      });
    },
    [handleControlInteract],
  );

  const toggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={stageRef}
      className="flex flex-col gap-4 rounded-2xl border bg-[#0f1115] p-3 text-neutral-100 shadow-lg sm:p-4"
    >
      <span className="sr-only" aria-live="polite">
        {lastEvent
          ? `${lastEvent.controlName}: ${lastEvent.status}`
          : "Konsol virtual siap digunakan"}
      </span>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-[#161920] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="text-neutral-300 hover:bg-neutral-800 hover:text-white"
          >
            <Link href="/app">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Dashboard
            </Link>
          </Button>
          <div className="h-5 w-px bg-neutral-800" aria-hidden="true" />
          <div className="flex items-center gap-2">
            <Sliders className="size-4 text-amber-400" aria-hidden="true" />
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white sm:text-base">
                Virtual Console grandMA2
              </h1>
              <p className="text-xs text-neutral-400">
                UI/UX Layout TouchOSC ({controlCount} kontrol interaktif · skala{" "}
                {scalePct}%)
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="layout-preset-select">
            Pilih layout konsol
          </label>
          <select
            id="layout-preset-select"
            value={activeLayout.id}
            onChange={(e) => {
              setSelectedLayoutId(e.target.value);
              setActivePageId("all");
            }}
            className="h-9 rounded-lg border border-neutral-700 bg-[#0d0f13] px-3 text-xs font-medium text-neutral-100 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {MOCK_CONSOLE_LAYOUTS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setFitMode((m) => (m === "fit" ? "width" : "fit"))
            }
            className="border-neutral-700 bg-[#0d0f13] text-neutral-200 hover:bg-neutral-800"
          >
            <Scan className="size-3.5" aria-hidden="true" />
            {fitMode === "fit" ? "Fit Layar" : "Lebar Penuh"}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowBounds((v) => !v)}
            className={
              showBounds
                ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25"
                : "border-neutral-700 bg-[#0d0f13] text-neutral-200 hover:bg-neutral-800"
            }
          >
            <Grid2x2 className="size-3.5" aria-hidden="true" />
            Koordinat
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setHapticsEnabled((v) => !v)}
            className={
              hapticsEnabled
                ? "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                : "border-neutral-700 bg-[#0d0f13] text-neutral-400 hover:bg-neutral-800"
            }
          >
            <Vibrate className="size-3.5" aria-hidden="true" />
            Getar
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLocked((v) => !v)}
            className={
              locked
                ? "border-red-500/60 bg-red-500/15 text-red-200 hover:bg-red-500/25"
                : "border-neutral-700 bg-[#0d0f13] text-neutral-200 hover:bg-neutral-800"
            }
          >
            {locked ? (
              <>
                <Lock className="size-3.5" aria-hidden="true" />
                Terkunci
              </>
            ) : (
              <>
                <Unlock className="size-3.5" aria-hidden="true" />
                Kunci
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleFullscreen}
            className="border-neutral-700 bg-[#0d0f13] text-neutral-200 hover:bg-neutral-800"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="size-3.5" aria-hidden="true" />
                Keluar Penuh
              </>
            ) : (
              <>
                <Maximize2 className="size-3.5" aria-hidden="true" />
                Layar Penuh
              </>
            )}
          </Button>
        </div>
      </header>

      <ConnectionStatusBanner
        connectionState={connectionState}
        profile={activeProfile}
        onProfileChange={setSelectedProfileId}
        onStateChange={setConnectionState}
      />

      <LayoutPageNav
        pages={layoutPages}
        activePageId={activePageId}
        onSelectPage={setActivePageId}
      />

      <TouchOscSurface
        key={activeLayout.id}
        root={activeLayout.root}
        canvasWidth={activeLayout.canvasWidth}
        canvasHeight={activeLayout.canvasHeight}
        activePageId={activePageId}
        fitMode={fitMode}
        showBounds={showBounds}
        hapticsEnabled={hapticsEnabled}
        locked={locked}
        txIndicator={txIndicator}
        onScaleChange={handleScaleChange}
        onControlInteract={handleControlInteract}
      />

      <ExecutionLogPanel
        lastEntry={lastEvent}
        history={history}
        isSending={txIndicator?.status === "SENDING"}
        sentCount={sentCount}
        simulateError={simulateError}
        activePrompt={activeProfile.prompt}
        onSendManualCommand={handleSendManualCommand}
        onToggleSimulateError={() => setSimulateError((v) => !v)}
        onClearHistory={() => {
          setHistory([]);
          setLastEvent(null);
        }}
        sourceLabel={`Sumber UI: ${activeLayout.sourceFilename} (${activeLayout.canvasWidth}×${activeLayout.canvasHeight})`}
      />
    </div>
  );
}
