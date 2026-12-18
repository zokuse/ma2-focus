"use client";

import {
  AlertTriangle,
  CheckCircle2,
  PlugZap,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getConnectionStatusMeta,
  MOCK_CONNECTION_PROFILES,
  type MockConnectionProfile,
  type TelnetConnectionState,
} from "@/lib/connection-status";

export type ConsoleTransportMode = "simulasi" | "real";

export interface RealTelnetConfig {
  host: string;
  port: number;
  username: string;
  password: string;
}

interface ConnectionStatusBannerProps {
  transportMode: ConsoleTransportMode;
  onTransportModeChange: (mode: ConsoleTransportMode) => void;
  connectionState: TelnetConnectionState;
  profile: MockConnectionProfile;
  realConfig: RealTelnetConfig;
  realError?: string | null;
  isConnecting?: boolean;
  onRealConfigChange: (next: RealTelnetConfig) => void;
  onRealConnect: () => void;
  onRealDisconnect: () => void;
  onProfileChange: (profileId: string) => void;
  onStateChange: (nextState: TelnetConnectionState) => void;
}

const TONE_CLASSES = {
  emerald: {
    container: "border-emerald-500/35 bg-emerald-950/35 text-emerald-100",
    badge: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    dot: "bg-emerald-400",
    detail: "text-emerald-200/80",
  },
  neutral: {
    container: "border-neutral-700 bg-neutral-900/80 text-neutral-200",
    badge: "border-neutral-600 bg-neutral-800 text-neutral-300",
    dot: "bg-neutral-400",
    detail: "text-neutral-400",
  },
  amber: {
    container: "border-amber-500/40 bg-amber-950/35 text-amber-100",
    badge: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    dot: "bg-amber-400 animate-pulse",
    detail: "text-amber-200/80",
  },
  red: {
    container: "border-red-500/45 bg-red-950/40 text-red-100",
    badge: "border-red-500/45 bg-red-500/15 text-red-300",
    dot: "bg-red-400",
    detail: "text-red-200/85",
  },
} as const;

export function ConnectionStatusBanner({
  transportMode,
  onTransportModeChange,
  connectionState,
  profile,
  realConfig,
  realError,
  isConnecting = false,
  onRealConfigChange,
  onRealConnect,
  onRealDisconnect,
  onProfileChange,
  onStateChange,
}: ConnectionStatusBannerProps) {
  const effectiveProfile: MockConnectionProfile =
    transportMode === "real"
      ? {
          id: "real-ma2",
          name: "grandMA2 Telnet",
          host: realConfig.host,
          port: realConfig.port,
          username: realConfig.username || "anonymous",
          showName: "Live Telnet",
          prompt: profile.prompt,
        }
      : profile;

  const meta = getConnectionStatusMeta(connectionState, effectiveProfile);
  const styles = TONE_CLASSES[meta.tone];

  const StatusIcon =
    connectionState === "connected"
      ? CheckCircle2
      : connectionState === "reconnecting" || isConnecting
        ? RefreshCw
        : connectionState === "failed"
          ? AlertTriangle
          : WifiOff;

  return (
    <section
      aria-label="Status koneksi grandMA2 Telnet"
      role="status"
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${styles.container}`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <StatusIcon
          className={`mt-0.5 size-4 shrink-0 ${
            connectionState === "reconnecting" || isConnecting
              ? "animate-spin"
              : ""
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${styles.badge}`}
            >
              <span className={`size-1.5 rounded-full ${styles.dot}`} />
              {meta.label}
            </span>
            <p className="font-medium text-white">
              {transportMode === "real"
                ? connectionState === "connected"
                  ? `Terhubung langsung ke ${realConfig.host}:${realConfig.port}`
                  : isConnecting
                    ? `Menghubungkan ke ${realConfig.host}:${realConfig.port}...`
                    : `Mode Telnet Langsung (${realConfig.host}:${realConfig.port})`
                : meta.headline}
            </p>
          </div>
          <p className={`mt-0.5 ${styles.detail}`}>
            {transportMode === "real" && realError
              ? realError
              : transportMode === "real" && connectionState !== "connected"
                ? "Aktifkan Setup → Console → Global Settings → Telnet / Remote Command Line di grandMA2, lalu klik Hubungkan."
                : meta.detail}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div
          className="inline-flex rounded-lg border border-neutral-700 bg-[#0d0f13] p-0.5"
          role="group"
          aria-label="Mode koneksi"
        >
          <button
            type="button"
            onClick={() => onTransportModeChange("simulasi")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              transportMode === "simulasi"
                ? "bg-amber-500/20 text-amber-200"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Simulasi
          </button>
          <button
            type="button"
            onClick={() => onTransportModeChange("real")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              transportMode === "real"
                ? "bg-emerald-500/20 text-emerald-200"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Telnet Real (MA2)
          </button>
        </div>

        {transportMode === "real" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (connectionState === "connected") {
                onRealDisconnect();
              } else {
                onRealConnect();
              }
            }}
            className="flex flex-wrap items-center gap-1.5"
          >
            <input
              type="text"
              aria-label="Host IP grandMA2"
              placeholder="127.0.0.1"
              value={realConfig.host}
              disabled={connectionState === "connected" || isConnecting}
              onChange={(e) =>
                onRealConfigChange({ ...realConfig, host: e.target.value })
              }
              className="h-8 w-28 rounded-lg border border-neutral-700 bg-[#0d0f13] px-2 font-mono text-[11px] text-neutral-100 disabled:opacity-60"
            />
            <input
              type="number"
              aria-label="Port Telnet grandMA2"
              placeholder="30000"
              value={realConfig.port}
              disabled={connectionState === "connected" || isConnecting}
              onChange={(e) =>
                onRealConfigChange({
                  ...realConfig,
                  port: Number(e.target.value) || 30000,
                })
              }
              className="h-8 w-16 rounded-lg border border-neutral-700 bg-[#0d0f13] px-2 font-mono text-[11px] text-neutral-100 disabled:opacity-60"
            />
            <input
              type="text"
              aria-label="Username grandMA2"
              placeholder="administrator"
              value={realConfig.username}
              disabled={connectionState === "connected" || isConnecting}
              onChange={(e) =>
                onRealConfigChange({ ...realConfig, username: e.target.value })
              }
              className="h-8 w-24 rounded-lg border border-neutral-700 bg-[#0d0f13] px-2 text-[11px] text-neutral-100 disabled:opacity-60"
            />
            <input
              type="password"
              aria-label="Password grandMA2"
              placeholder="admin"
              value={realConfig.password}
              disabled={connectionState === "connected" || isConnecting}
              onChange={(e) =>
                onRealConfigChange({ ...realConfig, password: e.target.value })
              }
              className="h-8 w-20 rounded-lg border border-neutral-700 bg-[#0d0f13] px-2 text-[11px] text-neutral-100 disabled:opacity-60"
            />
            {connectionState === "connected" ? (
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="h-8 border-neutral-700 bg-[#0d0f13] px-2.5 text-[11px] text-neutral-200 hover:bg-neutral-800"
              >
                Putuskan
              </Button>
            ) : (
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={isConnecting}
                className="h-8 border-emerald-500/40 bg-emerald-500/15 px-2.5 text-[11px] text-emerald-200 hover:bg-emerald-500/25"
              >
                <PlugZap className="size-3.5" aria-hidden="true" />
                {isConnecting ? "Menghubungkan..." : "Hubungkan"}
              </Button>
            )}
          </form>
        ) : (
          <>
            <label className="sr-only" htmlFor="mock-profile-select">
              Profil koneksi simulasi
            </label>
            <select
              id="mock-profile-select"
              value={profile.id}
              onChange={(e) => onProfileChange(e.target.value)}
              className="h-8 rounded-lg border border-neutral-700 bg-[#0d0f13] px-2.5 text-[11px] font-medium text-neutral-100 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {MOCK_CONNECTION_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.host})
                </option>
              ))}
            </select>

            {connectionState === "connected" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onStateChange("disconnected")}
                className="h-8 border-neutral-700 bg-[#0d0f13] px-2.5 text-[11px] text-neutral-200 hover:bg-neutral-800"
              >
                Putuskan
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onStateChange("connected")}
                className="h-8 border-emerald-500/40 bg-emerald-500/15 px-2.5 text-[11px] text-emerald-200 hover:bg-emerald-500/25"
              >
                <PlugZap className="size-3.5" aria-hidden="true" />
                Hubungkan (Simulasi)
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
