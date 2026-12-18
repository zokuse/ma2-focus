"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CornerDownLeft,
  Delete,
  LogIn,
  Maximize2,
  Minimize2,
  PlugZap,
  Send,
  Terminal,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type {
  ConsoleTransportMode,
  RealTelnetConfig,
} from "@/components/virtual-console/connection-status-banner";
import type { ExecutionLogEntry } from "@/components/virtual-console/execution-log-panel";
import { Ma2FullSurface } from "@/components/virtual-console/ma2-full-surface";
import {
  MOCK_CONNECTION_PROFILES,
  type TelnetConnectionState,
} from "@/lib/connection-status";
import { dispatchMockTelnetCommand } from "@/lib/mock-telnet-dispatcher";
import { translateTelnetErrorToPlainLanguage } from "@/lib/plain-error-messages";

interface VirtualConsoleViewProps {
  showDashboardLink?: boolean;
}

export function VirtualConsoleView({
  showDashboardLink = false,
}: VirtualConsoleViewProps) {
  const [transportMode, setTransportMode] =
    useState<ConsoleTransportMode>("simulasi");
  const [mockConnectionState] =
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

  const [locked, setLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showTelnetModal, setShowTelnetModal] = useState(false);
  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [manualCmd, setManualCmd] = useState("");
  const [cmdTokens, setCmdTokens] = useState<string[]>([]);
  const [lastEvent, setLastEvent] = useState<ExecutionLogEntry | null>(null);
  const [history, setHistory] = useState<ExecutionLogEntry[]>([]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const seqRef = useRef(0);

  const activeProfile = MOCK_CONNECTION_PROFILES[0];
  const connectionState =
    transportMode === "real" ? realConnectionState : mockConnectionState;
  const activePrompt =
    transportMode === "real" ? realPrompt : activeProfile.prompt;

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
        // ignore network poll errors
      });
    return () => {
      active = false;
    };
  }, [transportMode]);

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
      if (data.state === "connected") {
        setShowTelnetModal(false);
      }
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

  const dispatchCommand = useCallback(
    async (controlName: string, telnetCommand: string) => {
      seqRef.current += 1;
      const curSeq = seqRef.current;

      let res: Awaited<ReturnType<typeof dispatchMockTelnetCommand>>;
      if (transportMode === "real") {
        const cmd = telnetCommand.trim();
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
          if (data.prompt) setRealPrompt(data.prompt);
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
            err instanceof Error ? err.message : "Gagal mengirim perintah Telnet.";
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
      } else {
        res = await dispatchMockTelnetCommand({
          connectionState,
          profile: activeProfile,
          controlKey: `ctl-${curSeq}`,
          controlName,
          command: telnetCommand,
          rawValue: 1,
          translateError: translateTelnetErrorToPlainLanguage,
        });
      }

      const item: ExecutionLogEntry = {
        id: curSeq,
        time: new Date().toLocaleTimeString("id-ID", { hour12: false }),
        controlName,
        command: res.command,
        replyLine: res.replyLine,
        errorMessage: res.errorMessage,
        plainError: res.plainError,
        status: res.status,
        latencyMs: res.latencyMs,
        prompt: res.prompt,
      };
      setLastEvent(item);
      setHistory((prev) => [item, ...prev].slice(0, 20));
    },
    [transportMode, connectionState, activeProfile, realPrompt],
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
      void dispatchCommand("Please", "Please");
      return;
    }
    setCmdTokens([]);
    void dispatchCommand(fullCmd, fullCmd);
  }, [cmdTokens, dispatchCommand]);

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

  const isConnected = connectionState === "connected";

  return (
    <div
      ref={stageRef}
      className="relative flex min-h-screen w-full flex-col bg-black text-neutral-100"
    >
      {/* Ultra-slim single top bar */}
      <header className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-neutral-900 bg-[#07080a] px-2.5 text-xs">
        {/* Left: Compact Telnet status button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowTelnetModal((v) => !v)}
            className={`inline-flex h-6 items-center gap-1.5 rounded border px-2 text-[11px] font-medium transition-colors ${
              transportMode === "real"
                ? isConnected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-red-500/40 bg-red-500/15 text-red-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
            }`}
          >
            {isConnected ? (
              <Wifi className="size-3" />
            ) : (
              <WifiOff className="size-3" />
            )}
            <span>
              {transportMode === "real"
                ? isConnected
                  ? `MA2 ${realConfig.host}`
                  : `MA2 Offline`
                : "Simulasi"}
            </span>
          </button>

          {showDashboardLink ? (
            <Link
              href="/app"
              className="text-[11px] text-neutral-400 hover:text-white"
            >
              Dashboard
            </Link>
          ) : null}
        </div>

        {/* Center: Live Command Buffer or Last Reply */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
          <div className="flex w-full max-w-xl items-center gap-1.5 rounded border border-neutral-800/90 bg-black px-2 py-0.5 font-mono text-[11px]">
            <span className="shrink-0 text-amber-500">{activePrompt}</span>
            {cmdTokens.length > 0 ? (
              <span className="truncate text-white">
                {cmdTokens.join(" ")}
              </span>
            ) : lastEvent ? (
              <span
                className={`truncate ${
                  lastEvent.status === "EXECUTED"
                    ? "text-emerald-300/90"
                    : lastEvent.status === "ERROR" ||
                        lastEvent.status === "BLOCKED"
                      ? "text-red-300"
                      : "text-neutral-400"
                }`}
              >
                {lastEvent.replyLine || lastEvent.command}
              </span>
            ) : (
              <span className="truncate text-neutral-500">
                Ready — ketuk kontrol atau rangkai syntax + Please
              </span>
            )}
          </div>

          {cmdTokens.length > 0 ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={backspaceToken}
                title="Hapus"
                className="inline-flex h-6 items-center rounded border border-neutral-700 bg-neutral-900 px-1.5 text-neutral-300 hover:bg-neutral-800"
              >
                <Delete className="size-3" />
              </button>
              <button
                type="button"
                onClick={() => setCmdTokens([])}
                title="Clear"
                className="inline-flex h-6 items-center rounded border border-neutral-700 bg-neutral-900 px-1.5 text-neutral-300 hover:bg-neutral-800"
              >
                <Trash2 className="size-3" />
              </button>
              <button
                type="button"
                onClick={executeBuffer}
                className="inline-flex h-6 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/20 px-2 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/30"
              >
                <CornerDownLeft className="size-3" />
                Please
              </button>
            </div>
          ) : null}
        </div>

        {/* Right: 3 clean actions (Log, Fullscreen, Login) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLogDrawer((v) => !v)}
            className={`inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] transition-colors ${
              showLogDrawer
                ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                : "border-neutral-800 bg-neutral-900/70 text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            <Terminal className="size-3" />
            <span className="hidden sm:inline">Cmd</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar Fullscreen" : "Fullscreen"}
            className="inline-flex h-6 items-center rounded border border-neutral-800 bg-neutral-900/70 px-1.5 text-neutral-300 hover:bg-neutral-800"
          >
            {isFullscreen ? (
              <Minimize2 className="size-3" />
            ) : (
              <Maximize2 className="size-3" />
            )}
          </button>

          <Link
            href="/sign-in"
            className="inline-flex h-6 items-center gap-1 rounded border border-neutral-800 bg-neutral-900/70 px-2 text-[11px] text-neutral-200 hover:border-amber-500/40 hover:text-amber-200"
          >
            <LogIn className="size-3" />
            <span>Login</span>
          </Link>
        </div>
      </header>

      {/* Main Full-Screen Console Surface */}
      <Ma2FullSurface
        locked={locked}
        onToggleLock={() => setLocked((v) => !v)}
        onAppendToken={appendToken}
        onExecuteBuffer={executeBuffer}
        onDispatchCommand={(ev) => {
          void dispatchCommand(ev.controlName, ev.telnetCommand);
        }}
      />

      {/* Popover: Telnet Connection Setup */}
      {showTelnetModal ? (
        <div
          role="dialog"
          aria-label="Pengaturan Koneksi Telnet"
          className="fixed top-10 left-3 z-40 w-80 rounded-xl border border-neutral-700 bg-[#101216] p-3.5 text-xs shadow-2xl"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-semibold text-white">
              Koneksi grandMA2 Telnet
            </span>
            <button
              type="button"
              onClick={() => setShowTelnetModal(false)}
              className="rounded p-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-neutral-800 bg-black p-0.5">
            <button
              type="button"
              onClick={() => setTransportMode("simulasi")}
              className={`rounded-md py-1 text-[11px] font-medium ${
                transportMode === "simulasi"
                  ? "bg-amber-500/20 text-amber-200"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              Simulasi
            </button>
            <button
              type="button"
              onClick={() => setTransportMode("real")}
              className={`rounded-md py-1 text-[11px] font-medium ${
                transportMode === "real"
                  ? "bg-emerald-500/20 text-emerald-200"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              Telnet Real (MA2)
            </button>
          </div>

          {transportMode === "real" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (isConnected) {
                  void handleRealDisconnect();
                } else {
                  void handleRealConnect();
                }
              }}
              className="flex flex-col gap-2"
            >
              <div className="grid grid-cols-[1fr_76px] gap-1.5">
                <input
                  type="text"
                  aria-label="Host IP"
                  placeholder="127.0.0.1"
                  value={realConfig.host}
                  disabled={isConnected || isConnectingReal}
                  onChange={(e) =>
                    setRealConfig({ ...realConfig, host: e.target.value })
                  }
                  className="h-8 rounded border border-neutral-700 bg-black px-2 font-mono text-neutral-100"
                />
                <input
                  type="number"
                  aria-label="Port"
                  placeholder="30000"
                  value={realConfig.port}
                  disabled={isConnected || isConnectingReal}
                  onChange={(e) =>
                    setRealConfig({
                      ...realConfig,
                      port: Number(e.target.value) || 30000,
                    })
                  }
                  className="h-8 rounded border border-neutral-700 bg-black px-2 font-mono text-neutral-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  aria-label="Username"
                  placeholder="administrator"
                  value={realConfig.username}
                  disabled={isConnected || isConnectingReal}
                  onChange={(e) =>
                    setRealConfig({ ...realConfig, username: e.target.value })
                  }
                  className="h-8 rounded border border-neutral-700 bg-black px-2 text-neutral-100"
                />
                <input
                  type="password"
                  aria-label="Password"
                  placeholder="admin"
                  value={realConfig.password}
                  disabled={isConnected || isConnectingReal}
                  onChange={(e) =>
                    setRealConfig({ ...realConfig, password: e.target.value })
                  }
                  className="h-8 rounded border border-neutral-700 bg-black px-2 text-neutral-100"
                />
              </div>

              {realError ? (
                <p className="rounded border border-red-500/40 bg-red-950/40 px-2 py-1 text-[11px] text-red-200">
                  {realError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={isConnectingReal}
                className={`mt-1 inline-flex h-8 items-center justify-center gap-1.5 rounded border font-medium ${
                  isConnected
                    ? "border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
                    : "border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                }`}
              >
                <PlugZap className="size-3.5" />
                {isConnected
                  ? "Putuskan Koneksi"
                  : isConnectingReal
                    ? "Menghubungkan..."
                    : "Hubungkan ke grandMA2"}
              </button>
            </form>
          ) : (
            <p className="text-[11px] text-neutral-400">
              Mode simulasi aktif — semua tombol, fader, encoder, dan XY pad
              berjalan lokal tanpa hardware grandMA2.
            </p>
          )}
        </div>
      ) : null}

      {/* Popover: Compact Command Line & Recent Log */}
      {showLogDrawer ? (
        <div
          role="dialog"
          aria-label="Command Line dan Riwayat"
          className="fixed top-10 right-3 z-40 w-[min(92vw,420px)] rounded-xl border border-neutral-700 bg-[#101216] p-3 text-xs shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-white">
              Command Line & Riwayat
            </span>
            <button
              type="button"
              onClick={() => setShowLogDrawer(false)}
              className="rounded p-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
            >
              <X className="size-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = manualCmd.trim();
              if (!clean) return;
              void dispatchCommand("Command Line", clean);
              setManualCmd("");
            }}
            className="mb-2.5 flex gap-1.5"
          >
            <input
              type="text"
              value={manualCmd}
              onChange={(e) => setManualCmd(e.target.value)}
              placeholder="Contoh: Go Exec 1.1 atau ClearAll"
              className="h-8 flex-1 rounded border border-neutral-700 bg-black px-2.5 font-mono text-[11px] text-neutral-100"
            />
            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1 rounded border border-amber-500/40 bg-amber-500/20 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/30"
            >
              <Send className="size-3" />
              Kirim
            </button>
          </form>

          <div className="max-h-56 space-y-1 overflow-y-auto font-mono text-[11px]">
            {history.length === 0 ? (
              <p className="text-neutral-500">Belum ada perintah dikirim.</p>
            ) : (
              history.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded border border-neutral-800/80 bg-black/60 px-2 py-1"
                >
                  <span className="truncate text-neutral-200">
                    {entry.command}
                  </span>
                  <span
                    className={`shrink-0 text-[10px] ${
                      entry.status === "EXECUTED"
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}
                  >
                    {entry.latencyMs}ms
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
