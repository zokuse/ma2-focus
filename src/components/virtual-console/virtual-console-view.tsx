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
import type { ConsoleStatusTone } from "@/components/virtual-console/ma2-widgets";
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
type SettingsTab = "connect" | "cmd";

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

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10_000,
) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return await res.json();
  } finally {
    window.clearTimeout(timer);
  }
}

const TELNET_CONFIG_STORAGE_KEY = "vma2.telnetConfig.v1";
const API_TOKEN_STORAGE_KEY = "vma2.apiToken.v1";

function loadSessionApiToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(API_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function saveSessionApiToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    const clean = token.trim();
    if (clean) {
      window.sessionStorage.setItem(API_TOKEN_STORAGE_KEY, clean);
    } else {
      window.sessionStorage.removeItem(API_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function buildApiHeaders(
  apiToken: string,
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const clean = apiToken.trim();
  if (clean) {
    headers["Authorization"] = `Bearer ${clean}`;
  }
  return headers;
}

function loadSavedTelnetConfig(): Partial<RealTelnetConfig> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TELNET_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RealTelnetConfig>;
    const host = typeof parsed.host === "string" ? parsed.host.trim() : "";
    const port = Number(parsed.port);
    const username =
      typeof parsed.username === "string" ? parsed.username.trim() : "";
    if (!host) return null;
    return {
      host,
      port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 30000,
      username: username || "administrator",
    };
  } catch {
    return null;
  }
}

function saveTelnetConfig(cfg: RealTelnetConfig): void {
  if (typeof window === "undefined") return;
  try {
    // Store non-secret connection target only (never persist password in localStorage).
    window.localStorage.setItem(
      TELNET_CONFIG_STORAGE_KEY,
      JSON.stringify({
        host: cfg.host.trim(),
        port: Number(cfg.port) || 30000,
        username: cfg.username.trim() || "administrator",
      }),
    );
  } catch {
    // ignore storage quota errors
  }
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
  const [apiToken, setApiToken] = useState<string>(loadSessionApiToken);
  const [apiTokenRequired, setApiTokenRequired] = useState<boolean>(
    () => loadSessionApiToken().length > 0,
  );
  const [isConnectingReal, setIsConnectingReal] = useState(false);
  const [realConfig, setRealConfig] = useState<RealTelnetConfig>(() => {
    const saved = loadSavedTelnetConfig();
    return {
      host: saved?.host ?? "127.0.0.1",
      port: saved?.port ?? 30000,
      username: saved?.username ?? "administrator",
      // grandMA2 factory default; password is never persisted, so always
      // fall back to "admin" instead of an empty string (empty = Login incorrect).
      password: "admin",
    };
  });
  const configEditedRef = useRef<boolean>(loadSavedTelnetConfig() !== null);
  const prevRealStateRef = useRef<TelnetConnectionState>("disconnected");

  const [locked, setLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const canFullscreen =
    typeof document !== "undefined" && Boolean(document.fullscreenEnabled);

  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("connect");
  const [manualCmd, setManualCmd] = useState("");
  const [cmdTokens, setCmdTokens] = useState<string[]>([]);
  const [toast, setToast] = useState<ExecutionLogEntry | null>(null);
  const [history, setHistory] = useState<ExecutionLogEntry[]>([]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  const activeProfile = MOCK_CONNECTION_PROFILES[0];
  const connectionState =
    transportMode === "real" ? realConnectionState : mockConnectionState;
  const activePrompt =
    transportMode === "real" ? realPrompt : activeProfile.prompt;
  const isConnected = connectionState === "connected";

  const statusTone: ConsoleStatusTone =
    transportMode === "real"
      ? isConnected
        ? "connected"
        : connectionState === "reconnecting"
          ? "reconnecting"
          : "offline"
      : "sim";
  const statusLabel =
    transportMode === "real"
      ? isConnected
        ? "MA2"
        : connectionState === "reconnecting"
          ? "..."
          : "OFF"
      : "SIM";

  const showToastMessage = useCallback((entry: ExecutionLogEntry) => {
    setToast(entry);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, entry.status === "EXECUTED" ? 2200 : 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!showSettings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowSettings(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showSettings]);

  // Auto-attach to an already-active grandMA2 Telnet session on the server when opening on a new device (e.g. Android app).
  const hasAutoAttachedRef = useRef(false);
  useEffect(() => {
    if (hasAutoAttachedRef.current) return;
    hasAutoAttachedRef.current = true;
    let active = true;
    fetchJsonWithTimeout(
      "/api/telnet",
      { method: "GET", headers: buildApiHeaders(apiToken) },
      3000,
    )
      .then((data) => {
        if (!active || data?.state !== "connected") return;
        prevRealStateRef.current = "connected";
        setRealConnectionState("connected");
        setTransportMode("real");
        if (data?.prompt) setRealPrompt(data.prompt);
        if (typeof data?.luaAllowed === "boolean") {
          setLuaAllowed(data.luaAllowed);
        }
        if (!configEditedRef.current && data?.host) {
          setRealConfig((prev) => ({
            ...prev,
            host: data.host,
            port: Number(data.port) || 30000,
            username: data.username ?? prev.username,
          }));
        }
        setRealError(null);
      })
      .catch(() => {
        // stay in SIM mode if server status check fails on initial load
      });
    return () => {
      active = false;
    };
  }, [apiToken]);

  // Keep live connection state accurate when grandMA2 restarts or drops Wi-Fi
  useEffect(() => {
    if (transportMode !== "real") {
      prevRealStateRef.current = "disconnected";
      return;
    }
    let active = true;
    const pollStatus = () => {
      if (document.visibilityState === "hidden") return;
      fetchJsonWithTimeout(
        "/api/telnet",
        { method: "GET", headers: buildApiHeaders(apiToken) },
        4000,
      )
        .then((data) => {
          if (!active) return;
          if (data?.authRequired) {
            setApiTokenRequired(true);
            setRealError(data?.errorMessage ?? "Token API diperlukan.");
            return;
          }
          const nextState: TelnetConnectionState =
            data?.state ?? "disconnected";
          const prevState = prevRealStateRef.current;
          prevRealStateRef.current = nextState;

          setRealConnectionState(nextState);
          if (data?.prompt) setRealPrompt(data.prompt);
          if (typeof data?.luaAllowed === "boolean") {
            setLuaAllowed(data.luaAllowed);
          }
          if (!configEditedRef.current && data?.host) {
            setRealConfig((prev) => ({
              ...prev,
              host: data.host,
              port: Number(data.port) || 30000,
              username: data.username ?? prev.username,
            }));
          }
          setRealError(data?.lastError ?? null);

          if (prevState === "connected" && nextState !== "connected") {
            showToastMessage({
              id: ++seqRef.current,
              time: new Date().toLocaleTimeString("id-ID", { hour12: false }),
              controlName: "Telnet",
              command: "Connection Lost",
              replyLine: data?.lastError ?? "Koneksi Telnet terputus.",
              errorMessage: data?.lastError ?? "Koneksi Telnet terputus.",
              plainError: translateTelnetErrorToPlainLanguage(
                data?.lastError ?? "disconnected",
              ),
              status: "BLOCKED",
              latencyMs: 0,
              prompt: data?.prompt ?? realPrompt,
            });
          }
        })
        .catch(() => {
          // ignore transient poll errors while browser is offline
        });
    };

    pollStatus();
    const timer = window.setInterval(pollStatus, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [transportMode, realPrompt, showToastMessage, apiToken]);

  const handleRealConnect = useCallback(async () => {
    setIsConnectingReal(true);
    setRealError(null);
    setRealConnectionState("reconnecting");
    try {
      const data = await fetchJsonWithTimeout(
        "/api/telnet",
        {
          method: "POST",
          headers: buildApiHeaders(apiToken, {
            "Content-Type": "application/json",
          }),
          body: JSON.stringify({
            action: "connect",
            host: realConfig.host,
            port: realConfig.port,
            username: realConfig.username,
            password: realConfig.password,
          }),
        },
        12_000,
      );
      if (data?.authRequired) {
        setApiTokenRequired(true);
        setRealConnectionState("disconnected");
        setRealError(data.errorMessage ?? "Token API diperlukan atau tidak valid.");
        return;
      }
      const nextState: TelnetConnectionState = data.state ?? "failed";
      prevRealStateRef.current = nextState;
      setRealConnectionState(nextState);
      if (data.prompt) setRealPrompt(data.prompt);
      if (typeof data.luaAllowed === "boolean") setLuaAllowed(data.luaAllowed);
      setRealError(data.lastError ?? data.errorMessage ?? null);
      if (data.state === "connected") {
        saveTelnetConfig(realConfig);
        setShowSettings(false);
      }
    } catch (err) {
      setRealConnectionState("failed");
      setRealError(
        err instanceof Error && err.name === "AbortError"
          ? "Timeout menghubungi endpoint Telnet."
          : err instanceof Error
            ? err.message
            : "Gagal menghubungi endpoint Telnet.",
      );
    } finally {
      setIsConnectingReal(false);
    }
  }, [realConfig, apiToken]);

  const handleRealDisconnect = useCallback(async () => {
    try {
      await fetchJsonWithTimeout(
        "/api/telnet",
        {
          method: "POST",
          headers: buildApiHeaders(apiToken, {
            "Content-Type": "application/json",
          }),
          body: JSON.stringify({ action: "disconnect" }),
        },
        5000,
      );
    } catch {
      // still update local UI state
    } finally {
      prevRealStateRef.current = "disconnected";
      setRealConnectionState("disconnected");
      setRealError(null);
    }
  }, [apiToken]);

  const dispatchCommand = useCallback(
    async (controlName: string, telnetCommand: string): Promise<boolean> => {
      seqRef.current += 1;
      const curSeq = seqRef.current;

      let res: Awaited<ReturnType<typeof dispatchMockTelnetCommand>>;
      if (transportMode === "real") {
        const cmd = telnetCommand.trim();
        try {
          const data = await fetchJsonWithTimeout(
            "/api/telnet",
            {
              method: "POST",
              headers: buildApiHeaders(apiToken, {
                "Content-Type": "application/json",
              }),
              body: JSON.stringify({ action: "exec", command: cmd }),
            },
            6000,
          );
          if (data?.authRequired) {
            setApiTokenRequired(true);
          }
          if (data.status === "BLOCKED") {
            prevRealStateRef.current = "disconnected";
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
            err instanceof Error && err.name === "AbortError"
              ? "Perintah Telnet timeout."
              : err instanceof Error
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
      setHistory((prev) => [item, ...prev].slice(0, 30));
      // Only show toast when command fails/blocks so live focusing stays distraction-free
      if (item.status === "ERROR" || item.status === "BLOCKED") {
        showToastMessage(item);
      }
      return res.ok;
    },
    [transportMode, connectionState, activeProfile, realPrompt, showToastMessage, apiToken],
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
      setHistory((prev) => [item, ...prev].slice(0, 30));
      showToastMessage(item);
    },
    [realPrompt, showToastMessage],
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
    if (!el || !canFullscreen) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // ignore fullscreen rejection on restricted browsers
    }
  };

  return (
    <div
      ref={stageRef}
      className="relative flex min-h-dvh w-full flex-col bg-black text-neutral-100"
    >
      {/* Pure fullscreen focus console (zero permanent top bar) */}
      <Ma2FullSurface
        locked={locked}
        isRealConnected={
          transportMode === "real" && realConnectionState === "connected"
        }
        luaAllowed={luaAllowed}
        apiToken={apiToken}
        onAuthRequired={() => {
          setApiTokenRequired(true);
          setSettingsTab("connect");
          setShowSettings(true);
        }}
        statusTone={statusTone}
        statusLabel={statusLabel}
        onOpenSettings={() => {
          setShowSettings(true);
        }}
        onToggleLock={() => setLocked((v) => !v)}
        onAppendToken={appendToken}
        onExecuteBuffer={executeBuffer}
        onDispatchCommand={(ev) =>
          dispatchCommand(ev.controlName, ev.telnetCommand)
        }
        onLocalStatus={recordLocalStatus}
      />

      {/* Floating Command Buffer Pill — appears ONLY while typing tokens */}
      {cmdTokens.length > 0 ? (
        <div
          role="status"
          aria-live="polite"
          style={{ top: "max(0.625rem, env(safe-area-inset-top))" }}
          className="fixed left-1/2 z-30 flex w-[min(94vw,520px)] -translate-x-1/2 items-center gap-1.5 rounded-xl border border-amber-500/50 bg-[#0d0c08]/95 px-3 py-1.5 font-mono text-xs shadow-2xl backdrop-blur-sm"
        >
          <span className="shrink-0 text-amber-500">{activePrompt}</span>
          <span className="min-w-0 flex-1 truncate font-semibold text-white">
            {cmdTokens.join(" ")}
          </span>
          <button
            type="button"
            onClick={backspaceToken}
            title="Hapus"
            aria-label="Hapus token terakhir"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
          >
            <Delete className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCmdTokens([])}
            title="Clear"
            aria-label="Bersihkan buffer perintah"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
          >
            <Trash2 className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={executeBuffer}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
          >
            <CornerDownLeft className="size-3.5" />
            <span>Please</span>
          </button>
        </div>
      ) : null}

      {/* Floating Toast — appears only on error/sync notice (tap to inspect full Log) */}
      {toast && cmdTokens.length === 0 && !showSettings ? (
        <button
          type="button"
          onClick={() => {
            setSettingsTab("cmd");
            setShowSettings(true);
            setToast(null);
          }}
          style={{ top: "max(0.625rem, env(safe-area-inset-top))" }}
          className={`fixed left-1/2 z-30 flex max-w-[min(92vw,460px)] -translate-x-1/2 items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs shadow-2xl backdrop-blur-sm ${
            toast.status === "EXECUTED"
              ? "border-emerald-500/45 bg-emerald-950/90 text-emerald-200"
              : "border-red-500/50 bg-red-950/90 text-red-200"
          }`}
        >
          <span className="truncate font-medium">
            {toast.plainError?.title ?? toast.replyLine ?? toast.command}
          </span>
        </button>
      ) : null}

      {/* Unified Settings Modal: Koneksi Telnet + Command Line & Riwayat */}
      {showSettings ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Koneksi dan Command Line"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSettings(false);
          }}
          className="safe-px safe-pt safe-pb fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px]"
        >
          <div className="flex w-full max-w-md sm:max-w-xl max-h-[calc(100dvh-20px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col overflow-hidden rounded-xl border border-[#9A6414] bg-[#101216] text-xs shadow-2xl">
            {/* Sticky Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-neutral-800/80 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSettingsTab("connect")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                    settingsTab === "connect"
                      ? "border-amber-400 bg-amber-500/20 text-amber-200"
                      : "border-neutral-800 bg-black text-neutral-400 hover:text-white"
                  }`}
                >
                  {isConnected ? (
                    <Wifi className="size-3.5 text-emerald-400" />
                  ) : (
                    <WifiOff className="size-3.5 text-red-400" />
                  )}
                  Koneksi
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsTab("cmd")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                    settingsTab === "cmd"
                      ? "border-amber-400 bg-amber-500/20 text-amber-200"
                      : "border-neutral-800 bg-black text-neutral-400 hover:text-white"
                  }`}
                >
                  <Terminal className="size-3.5" />
                  Cmd & Log
                </button>
              </div>

              <div className="flex items-center gap-1">
                {canFullscreen ? (
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    title={isFullscreen ? "Keluar Fullscreen" : "Fullscreen"}
                    aria-label={isFullscreen ? "Keluar Fullscreen" : "Fullscreen"}
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="size-4" />
                    ) : (
                      <Maximize2 className="size-4" />
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  aria-label="Tutup dialog"
                  className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex flex-1 min-h-0 flex-col overflow-y-auto p-3">
              {settingsTab === "connect" ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-neutral-800 bg-black p-0.5">
                    <button
                      type="button"
                      onClick={() => setTransportMode("simulasi")}
                      className={`h-8 rounded-md text-xs font-semibold ${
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
                      className={`h-8 rounded-md text-xs font-semibold ${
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
                      {/* Wide 2-column form on landscape/tablet, stacked cleanly on narrow portrait */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="grid grid-cols-[1fr_76px] gap-1.5">
                          <input
                            type="text"
                            aria-label="Host IP"
                            placeholder="127.0.0.1"
                            value={realConfig.host}
                            disabled={isConnected || isConnectingReal}
                            onChange={(e) => {
                              configEditedRef.current = true;
                              setRealConfig({
                                ...realConfig,
                                host: e.target.value,
                              });
                            }}
                            className="h-10 min-w-0 rounded-lg border border-neutral-700 bg-black px-2.5 font-mono text-xs text-neutral-100"
                          />
                          <input
                            type="number"
                            min={1}
                            max={65535}
                            aria-label="Port"
                            placeholder="30000"
                            value={realConfig.port}
                            disabled={isConnected || isConnectingReal}
                            onChange={(e) => {
                              configEditedRef.current = true;
                              setRealConfig({
                                ...realConfig,
                                port: Number(e.target.value) || 30000,
                              });
                            }}
                            className="h-10 rounded-lg border border-neutral-700 bg-black px-2 font-mono text-xs text-neutral-100"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            aria-label="Username"
                            placeholder="administrator"
                            value={realConfig.username}
                            disabled={isConnected || isConnectingReal}
                            onChange={(e) => {
                              configEditedRef.current = true;
                              setRealConfig({
                                ...realConfig,
                                username: e.target.value,
                              });
                            }}
                            className="h-10 min-w-0 rounded-lg border border-neutral-700 bg-black px-2.5 text-xs text-neutral-100"
                          />
                          <input
                            type="password"
                            aria-label="Password"
                            placeholder="admin"
                            value={realConfig.password}
                            disabled={isConnected || isConnectingReal}
                            onChange={(e) => {
                              configEditedRef.current = true;
                              setRealConfig({
                                ...realConfig,
                                password: e.target.value,
                              });
                            }}
                            className="h-10 min-w-0 rounded-lg border border-neutral-700 bg-black px-2.5 text-xs text-neutral-100"
                          />
                        </div>
                      </div>

                      {apiTokenRequired ? (
                        <input
                          type="password"
                          aria-label="Token API Server"
                          placeholder="VMA2_API_TOKEN (wajib jika diaktifkan di server)"
                          value={apiToken}
                          onChange={(e) => {
                            setApiToken(e.target.value);
                            saveSessionApiToken(e.target.value);
                          }}
                          className="h-10 rounded-lg border border-amber-500/50 bg-black px-2.5 font-mono text-xs text-neutral-100"
                        />
                      ) : null}

                      {isConnected ? (
                        <p className="rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-2.5 py-1.5 text-[11px] text-emerald-200">
                          Terhubung ({realPrompt}) ·{" "}
                          {luaAllowed
                            ? "Lua Aktif (Hardkey didukung)"
                            : "Lua Nonaktif (CLI Teks saja)"}
                        </p>
                      ) : null}

                      {realError ? (
                        <p className="rounded-lg border border-red-500/40 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-200">
                          {realError}
                        </p>
                      ) : null}

                      <button
                        type="submit"
                        disabled={isConnectingReal}
                        className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border text-xs font-semibold ${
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
                      Mode simulasi aktif — semua kontrol focusing berjalan lokal
                      tanpa hardware grandMA2.
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex flex-1 min-h-0 flex-col gap-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = manualCmd.trim();
                      if (!clean) return;
                      void dispatchCommand("Command Line", clean);
                      setManualCmd("");
                    }}
                    className="flex shrink-0 gap-1.5"
                  >
                    <input
                      type="text"
                      value={manualCmd}
                      onChange={(e) => setManualCmd(e.target.value)}
                      placeholder="Contoh: Fixture 1001 At Full"
                      className="h-10 flex-1 min-w-0 rounded-lg border border-neutral-700 bg-black px-2.5 font-mono text-xs text-neutral-100"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
                    >
                      <Send className="size-3.5" />
                      Kirim
                    </button>
                  </form>

                  <div className="ma2-scroll flex-1 min-h-[96px] max-h-60 sm:max-h-72 space-y-1.5 overflow-y-auto text-xs">
                    {history.length === 0 ? (
                      <p className="text-neutral-500">Belum ada perintah dikirim.</p>
                    ) : (
                      history.map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-lg border border-neutral-800/90 bg-black/70 px-2.5 py-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono">
                            <span className="truncate font-medium text-neutral-100">
                              {entry.command}
                            </span>
                            <span
                              className={`shrink-0 text-[11px] font-semibold ${
                                entry.status === "EXECUTED"
                                  ? "text-emerald-400"
                                  : entry.status === "UNMAPPED"
                                    ? "text-amber-300"
                                    : "text-red-400"
                              }`}
                            >
                              {entry.time} · {entry.latencyMs}ms
                            </span>
                          </div>
                          {entry.plainError ? (
                            <div className="mt-1 rounded border border-red-500/30 bg-red-950/30 px-2 py-1 text-[11px] leading-snug text-red-200">
                              <div className="font-semibold text-red-300">
                                {entry.plainError.title}
                              </div>
                              <div className="mt-0.5 text-neutral-200/90">
                                {entry.plainError.explanation}
                              </div>
                              <div className="mt-0.5 text-amber-200/90">
                                Saran: {entry.plainError.actionHint}
                              </div>
                            </div>
                          ) : entry.replyLine && entry.replyLine !== entry.command ? (
                            <div className="mt-0.5 truncate font-mono text-[11px] text-neutral-400">
                              {entry.replyLine}
                            </div>
                          ) : null}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
