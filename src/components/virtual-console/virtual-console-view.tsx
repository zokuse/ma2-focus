import { useCallback, useEffect, useRef, useState } from "react";
import {
  CornerDownLeft,
  Delete,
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
import { Ma2FullSurface } from "@/components/virtual-console/ma2-full-surface";
import {
  MOCK_CONNECTION_PROFILES,
  type TelnetConnectionState,
} from "@/lib/connection-status";
import { dispatchMockTelnetCommand } from "@/lib/mock-telnet-dispatcher";
import {
  translateTelnetErrorToPlainLanguage,
  type PlainLanguageError,
} from "@/lib/plain-error-messages";

type ConsoleTransportMode = "simulasi" | "real";

interface RealTelnetConfig {
  host: string;
  port: number;
  username: string;
  password: string;
}

interface ExecutionLogEntry {
  id: number;
  time: string;
  controlName: string;
  command: string;
  replyLine: string;
  errorMessage?: string;
  plainError?: PlainLanguageError;
  status: "EXECUTED" | "BLOCKED" | "ERROR" | "UNMAPPED";
  latencyMs: number;
  prompt: string;
}

export function VirtualConsoleView() {
  const [transportMode, setTransportMode] =
    useState<ConsoleTransportMode>("simulasi");
  const [mockConnectionState] =
    useState<TelnetConnectionState>("connected");
  const [realConnectionState, setRealConnectionState] =
    useState<TelnetConnectionState>("disconnected");
  const [realPrompt, setRealPrompt] = useState("[Fixture]>");
  const [realError, setRealError] = useState<string | null>(null);
  const [luaAllowed, setLuaAllowed] = useState<boolean>(true);
  const [localIps, setLocalIps] = useState<string[]>(["127.0.0.1", "2.0.0.1"]);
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
        if (typeof data?.luaAllowed === "boolean") setLuaAllowed(data.luaAllowed);
        if (Array.isArray(data?.localIps) && data.localIps.length > 0) {
          setLocalIps(data.localIps);
        }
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
      if (typeof data.luaAllowed === "boolean") setLuaAllowed(data.luaAllowed);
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

  const recordLocalStatus = useCallback(
    (controlName: string, message: string, isError = false) => {
      seqRef.current += 1;
      const curSeq = seqRef.current;
      const item: ExecutionLogEntry = {
        id: curSeq,
        time: new Date().toLocaleTimeString("id-ID", { hour12: false }),
        controlName,
        command: `[Local] ${message}`,
        replyLine: message,
        errorMessage: isError ? message : undefined,
        plainError: isError
          ? translateTelnetErrorToPlainLanguage(message)
          : undefined,
        status: isError ? "ERROR" : "EXECUTED",
        latencyMs: 0,
        prompt: realPrompt,
      };
      setLastEvent(item);
      setHistory((prev) => [item, ...prev].slice(0, 20));
    },
    [realPrompt],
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
      {/* Touch-friendly top utility bar */}
      <header className="flex min-h-[46px] shrink-0 items-center justify-between gap-2 border-b border-neutral-900 bg-[#07080a] px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowTelnetModal((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
              transportMode === "real"
                ? isConnected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-red-500/40 bg-red-500/15 text-red-300"
                : "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
            }`}
          >
            {isConnected ? (
              <Wifi className="size-4" />
            ) : (
              <WifiOff className="size-4" />
            )}
            <span>
              {transportMode === "real"
                ? isConnected
                  ? `MA2 ${realConfig.host}`
                  : `MA2 Offline`
                : "Simulasi"}
            </span>
          </button>
        </div>

        {/* Center: Live Command Buffer or Last Reply */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
          <div className="flex h-9 w-full max-w-xl items-center gap-1.5 rounded-lg border border-neutral-800/90 bg-black px-2.5 font-mono text-xs">
            <span className="shrink-0 text-amber-500">{activePrompt}</span>
            {cmdTokens.length > 0 ? (
              <span className="truncate font-semibold text-white">
                {cmdTokens.join(" ")}
              </span>
            ) : lastEvent ? (
              <span
                className={`truncate ${
                  lastEvent.status === "EXECUTED"
                    ? "text-emerald-300/95"
                    : lastEvent.status === "ERROR" ||
                        lastEvent.status === "BLOCKED"
                      ? "text-red-300"
                      : "text-neutral-300"
                }`}
              >
                {lastEvent.replyLine || lastEvent.command}
              </span>
            ) : (
              <span className="truncate text-neutral-500">
                Ready — pilih kontrol atau syntax + Please
              </span>
            )}
          </div>

          {cmdTokens.length > 0 ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={backspaceToken}
                title="Hapus"
                className="inline-flex h-9 items-center rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 text-neutral-200 hover:bg-neutral-800"
              >
                <Delete className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setCmdTokens([])}
                title="Clear"
                className="inline-flex h-9 items-center rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 text-neutral-200 hover:bg-neutral-800"
              >
                <Trash2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={executeBuffer}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
              >
                <CornerDownLeft className="size-4" />
                <span className="hidden sm:inline">Please</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Right: Cmd & Fullscreen */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLogDrawer((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
              showLogDrawer
                ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                : "border-neutral-800 bg-neutral-900/80 text-neutral-200 hover:bg-neutral-800"
            }`}
          >
            <Terminal className="size-4" />
            <span className="hidden sm:inline">Cmd</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar Fullscreen" : "Fullscreen"}
            className="inline-flex h-9 items-center rounded-lg border border-neutral-800 bg-neutral-900/80 px-2.5 text-neutral-200 hover:bg-neutral-800"
          >
            {isFullscreen ? (
              <Minimize2 className="size-4" />
            ) : (
              <Maximize2 className="size-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Full-Screen Console Surface */}
      <Ma2FullSurface
        locked={locked}
        isRealConnected={
          transportMode === "real" && realConnectionState === "connected"
        }
        onToggleLock={() => setLocked((v) => !v)}
        onAppendToken={appendToken}
        onExecuteBuffer={executeBuffer}
        onDispatchCommand={(ev) => {
          void dispatchCommand(ev.controlName, ev.telnetCommand);
        }}
        onLocalStatus={recordLocalStatus}
      />

      {/* Popover: Telnet Connection Setup */}
      {showTelnetModal ? (
        <div
          role="dialog"
          aria-label="Pengaturan Koneksi Telnet"
          className="fixed top-14 left-3 right-3 sm:right-auto z-40 sm:w-96 rounded-xl border border-neutral-700 bg-[#101216] p-4 text-xs shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold text-white">
              Koneksi grandMA2 Telnet
            </span>
            <button
              type="button"
              onClick={() => setShowTelnetModal(false)}
              className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-lg border border-neutral-800 bg-black p-1">
            <button
              type="button"
              onClick={() => setTransportMode("simulasi")}
              className={`min-h-[38px] rounded-md text-xs font-semibold ${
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
              className={`min-h-[38px] rounded-md text-xs font-semibold ${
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
              className="flex flex-col gap-2.5"
            >
              {/* Quick 1-tap IP presets (localhost, MA2 Loopback, LAN IP) */}
              <div className="flex flex-wrap items-center gap-1">
                {localIps.slice(0, 4).map((candidate) => (
                  <button
                    key={candidate}
                    type="button"
                    disabled={isConnected || isConnectingReal}
                    onClick={() =>
                      setRealConfig({ ...realConfig, host: candidate })
                    }
                    className={`rounded border px-2 py-1 font-mono text-[11px] transition-colors disabled:opacity-50 ${
                      realConfig.host === candidate
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-neutral-700 bg-black text-neutral-400 hover:text-white"
                    }`}
                  >
                    {candidate === "2.0.0.1"
                      ? "2.0.0.1 (Loopback)"
                      : candidate === "127.0.0.1"
                        ? "127.0.0.1 (Local)"
                        : candidate}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-[1fr_84px] gap-2">
                <input
                  type="text"
                  aria-label="Host IP"
                  placeholder="127.0.0.1"
                  value={realConfig.host}
                  disabled={isConnected || isConnectingReal}
                  onChange={(e) =>
                    setRealConfig({ ...realConfig, host: e.target.value })
                  }
                  className="h-11 rounded-lg border border-neutral-700 bg-black px-3 font-mono text-sm text-neutral-100"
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
                  className="h-11 rounded-lg border border-neutral-700 bg-black px-2.5 font-mono text-sm text-neutral-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  aria-label="Username"
                  placeholder="administrator"
                  value={realConfig.username}
                  disabled={isConnected || isConnectingReal}
                  onChange={(e) =>
                    setRealConfig({ ...realConfig, username: e.target.value })
                  }
                  className="h-11 rounded-lg border border-neutral-700 bg-black px-3 text-sm text-neutral-100"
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
                  className="h-11 rounded-lg border border-neutral-700 bg-black px-3 text-sm text-neutral-100"
                />
              </div>

              {isConnected ? (
                <p className="rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-3 py-1.5 text-[11px] text-emerald-200">
                  Terhubung ({realPrompt}) ·{" "}
                  {luaAllowed
                    ? "Lua Aktif (Hardkey didukung)"
                    : "Lua Nonaktif (CLI Teks saja)"}
                </p>
              ) : null}

              {realError ? (
                <p className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                  {realError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={isConnectingReal}
                className={`mt-1 inline-flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-semibold ${
                  isConnected
                    ? "border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
                    : "border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                }`}
              >
                <PlugZap className="size-4" />
                {isConnected
                  ? "Putuskan Koneksi"
                  : isConnectingReal
                    ? "Menghubungkan..."
                    : "Hubungkan ke grandMA2"}
              </button>
            </form>
          ) : (
            <p className="text-xs leading-relaxed text-neutral-400">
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
          className="fixed top-14 left-3 right-3 sm:left-auto z-40 sm:w-[440px] rounded-xl border border-neutral-700 bg-[#101216] p-4 text-xs shadow-2xl"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-sm font-semibold text-white">
              Command Line & Riwayat
            </span>
            <button
              type="button"
              onClick={() => setShowLogDrawer(false)}
              className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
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
            className="mb-3 flex gap-2"
          >
            <input
              type="text"
              value={manualCmd}
              onChange={(e) => setManualCmd(e.target.value)}
              placeholder="Contoh: Go Exec 1.1 atau ClearAll"
              className="h-11 flex-1 rounded-lg border border-neutral-700 bg-black px-3 font-mono text-sm text-neutral-100"
            />
            <button
              type="submit"
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 px-4 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              <Send className="size-4" />
              Kirim
            </button>
          </form>

          <div className="max-h-60 space-y-1.5 overflow-y-auto font-mono text-xs">
            {history.length === 0 ? (
              <p className="text-neutral-500">Belum ada perintah dikirim.</p>
            ) : (
              history.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800/80 bg-black/60 px-2.5 py-2"
                >
                  <span className="truncate text-neutral-200">
                    {entry.command}
                  </span>
                  <span
                    className={`shrink-0 text-[11px] font-semibold ${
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
