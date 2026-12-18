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

interface ConnectionStatusBannerProps {
  connectionState: TelnetConnectionState;
  profile: MockConnectionProfile;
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
  connectionState,
  profile,
  onProfileChange,
  onStateChange,
}: ConnectionStatusBannerProps) {
  const meta = getConnectionStatusMeta(connectionState, profile);
  const styles = TONE_CLASSES[meta.tone];

  const StatusIcon =
    connectionState === "connected"
      ? CheckCircle2
      : connectionState === "reconnecting"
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
            connectionState === "reconnecting" ? "animate-spin" : ""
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
            <p className="font-medium text-white">{meta.headline}</p>
          </div>
          <p className={`mt-0.5 ${styles.detail}`}>{meta.detail}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <label className="sr-only" htmlFor="mock-profile-select">
          Profil koneksi mock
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
            Hubungkan (Mock)
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() =>
            onStateChange(
              connectionState === "reconnecting" ? "failed" : "reconnecting",
            )
          }
          className="h-8 px-2 text-[11px] text-neutral-300 hover:bg-white/10 hover:text-white"
        >
          {connectionState === "reconnecting"
            ? "Simulasi Gagal"
            : "Simulasi Reconnect"}
        </Button>
      </div>
    </section>
  );
}
