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
import {
  ConnectionStatusBanner,
  type ConsoleTransportMode,
  type RealTelnetConfig,
} from "@/components/virtual-console/connection-status-banner";
import {
  ExecutionLogPanel,
  type ExecutionLogEntry,
} from "@/components/virtual-console/execution-log-panel";
import { LayoutPageNav } from "@/components/virtual-console/layout-page-nav";
import { Ma2FullSurface } from "@/components/virtual-console/ma2-full-surface";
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

interface VirtualConsoleViewProps {
  showDashboardLink?: boolean;
}

export function VirtualConsoleView({
  showDashboardLink = false,
}: VirtualConsoleViewProps) {
  const [surfacePreset, setSurfacePreset] = useState<"full-mmg" | "lite">(
    "full-mmg",
  );
  const [transportMode, setTransportMode] =
    useState<ConsoleTransportMode>("simulasi");
  const [selectedLayoutId, setSelectedLayoutId] = useState(
    MOCK_CONSOLE_LAYOUTS[0].id,
  );
  const [activePageId, setActivePageId] = useState("all");
  const [selectedProfileId, setSelectedProfileId] = useState(
    MOCK_CONNECTION_PROFILES[0].id,
  );
  const [mockConnectionState, setMockConnectionState] =
    useState<TelnetConnectionState>("connected");
  const [realConnectionState, setRealConnectionState] =
    useState<TelnetConnectionState>("disconnected");
  const [realPrompt, setRealPrompt] = useState("[Fixture]>");
  const [realError, setRealError] = useState<string | null>(null);
  const [isConnectingReal, setIsConnectingReal] = useState(false);
  const [realConfig, setRealConfig] = useState<RealTelnetConfig>({
    host: "127.0.0.1",
    port: 30000,
    username: "administrator",
    password: "admin",
  });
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

  const connectionState =
    transportMode === "real" ? realConnectionState : mockConnectionState;

  useEffect(() => {
    if (transportMode !== "real") return;
    let active = true;
    fetch("/api/telnet")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.state) setRealConnectionState(data.state);
        if (data?.prompt) setRealPrompt(data.prompt);
        if (data?.host) {
          setRealConfig((prev) => ({
            ...prev,
            host: data.host,
            port: Number(data.port) || 30000,
            username: data.username ?? prev.username,
          }));
        }
        setRealError(data?.lastError ?? null);
      })
      .catch(() => {
        // keep current UI state if poll fails
      });
    return () => {
      active = false;
    };
  }, [transportMode]);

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

  const handleRealConnect = useCallback(async () => {
    setIsConnectingReal(true);
    setRealError(null);
    setRealConnectionState("reconnecting");
    try {
      const res = await fetch("/api/telnet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "connect",
          host: realConfig.host,
          port: realConfig.port,
          username: realConfig.username,
          password: realConfig.password,
        }),
      });
      const data = await res.json();
      setRealConnectionState(data.state ?? "failed");
      if (data.prompt) setRealPrompt(data.prompt);
      setRealError(data.lastError ?? null);
    } catch (err) {
      setRealConnectionState("failed");
      setRealError(
        err instanceof Error ? err.message : "Gagal menghubungi endpoint Telnet.",
      );
    } finally {
      setIsConnectingReal(false);
    }
  }, [realConfig]);

  const handleRealDisconnect = useCallback(async () => {
    try {
      await fetch("/api/telnet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
    } finally {
      setRealConnectionState("disconnected");
      setRealError(null);
    }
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

      let res: Awaited<ReturnType<typeof dispatchMockTelnetCommand>>;
      if (transportMode === "real") {
        const cmd = ev.telnetCommand?.trim();
        if (!cmd) {
          res = {
            ok: true,
            status: "UNMAPPED",
            command: `[Lokal UI] ${ev.controlName}`,
            replyLine: "Aksi lokal UI dijalankan (belum ada mapping Telnet).",
            latencyMs: 1,
            prompt: realPrompt,
          };
        } else {
          try {
            const response = await fetch("/api/telnet", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "exec", command: cmd }),
            });
            const data = await response.json();
            if (data.status === "BLOCKED") {
              setRealConnectionState("disconnected");
            }
            if (data.prompt) {
              setRealPrompt(data.prompt);
            }
            res = {
              ok: Boolean(data.ok),
              status: data.status ?? "ERROR",
              command: data.command ?? cmd,
              replyLine: data.replyLine ?? "",
              errorMessage: data.errorMessage,
              plainError: data.plainError,
              latencyMs: data.latencyMs ?? 1,
              prompt: data.prompt ?? realPrompt,
            };
          } catch (err) {
            const rawErr =
              err instanceof Error
                ? err.message
                : "Gagal mengirim perintah Telnet.";
            res = {
              ok: false,
              status: "BLOCKED",
              command: cmd,
              replyLine: rawErr,
              errorMessage: rawErr,
              plainError: translateTelnetErrorToPlainLanguage(rawErr),
              latencyMs: 1,
              prompt: realPrompt,
            };
          }
        }
      } else {
        res = await dispatchMockTelnetCommand({
          connectionState,
          profile: activeProfile,
          controlKey: ev.nodeId,
          controlName: ev.controlName,
          command: ev.telnetCommand,
          rawValue: ev.value,
          simulateConsoleError: simulateError,
          translateError: translateTelnetErrorToPlainLanguage,
        });
      }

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
    [transportMode, connectionState, activeProfile, simulateError, realPrompt],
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
          {showDashboardLink ? (
            <>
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
            </>
          ) : null}
          <div className="flex items-center gap-2">
            <Sliders className="size-4 text-amber-400" aria-hidden="true" />
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white sm:text-base">
                Virtual Console grandMA2
              </h1>
              <p className="text-xs text-neutral-400">
                {surfacePreset === "full-mmg"
                  ? "TouchOSC Full Reference (Main · Encoder · Exec 1–30 · Actions · Pos Maker)"
                  : `UI/UX Layout Lite (${controlCount} kontrol interaktif · skala ${scalePct}%)`}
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
            value={surfacePreset === "full-mmg" ? "full-mmg" : activeLayout.id}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "full-mmg") {
                setSurfacePreset("full-mmg");
              } else {
                setSurfacePreset("lite");
                setSelectedLayoutId(val);
                setActivePageId("all");
              }
            }}
            className="h-9 rounded-lg border border-neutral-700 bg-[#0d0f13] px-3 text-xs font-medium text-neutral-100 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <option value="full-mmg">MMG Full Console (7 Layar)</option>
            {MOCK_CONSOLE_LAYOUTS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                Lite: {preset.name}
              </option>
            ))}
          </select>

          {surfacePreset === "lite" ? (
            <>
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
            </>
          ) : null}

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
        transportMode={transportMode}
        onTransportModeChange={setTransportMode}
        connectionState={connectionState}
        profile={activeProfile}
        realConfig={realConfig}
        realError={realError}
        isConnecting={isConnectingReal}
        onRealConfigChange={setRealConfig}
        onRealConnect={handleRealConnect}
        onRealDisconnect={handleRealDisconnect}
        onProfileChange={setSelectedProfileId}
        onStateChange={setMockConnectionState}
      />

      {surfacePreset === "full-mmg" ? (
        <Ma2FullSurface
          locked={locked}
          onToggleLock={() => setLocked((v) => !v)}
          activePrompt={
            transportMode === "real" ? realPrompt : activeProfile.prompt
          }
          onDispatchCommand={(ev) => {
            void handleControlInteract({
              nodeId: ev.nodeId,
              controlName: ev.controlName,
              controlType: "BUTTON",
              action: "press",
              value: 1,
              telnetCommand: ev.telnetCommand,
            });
          }}
        />
      ) : (
        <>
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
        </>
      )}

      <ExecutionLogPanel
        lastEntry={lastEvent}
        history={history}
        isSending={txIndicator?.status === "SENDING"}
        sentCount={sentCount}
        simulateError={simulateError}
        activePrompt={
          transportMode === "real" ? realPrompt : activeProfile.prompt
        }
        onSendManualCommand={handleSendManualCommand}
        onToggleSimulateError={() => setSimulateError((v) => !v)}
        onClearHistory={() => {
          setHistory([]);
          setLastEvent(null);
        }}
        sourceLabel={
          surfacePreset === "full-mmg"
            ? "Sumber UI: MMG MA2 TouchOSC Full Reference (16:10)"
            : `Sumber UI: ${activeLayout.sourceFilename} (${activeLayout.canvasWidth}×${activeLayout.canvasHeight})`
        }
      />
    </div>
  );
}
