"use client";

import {
  AlertCircle,
  CheckCircle2,
  Send,
  Terminal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ExecutionLogEntry {
  id: number;
  time: string;
  controlName: string;
  command: string;
  replyLine: string;
  errorMessage?: string;
  status: "EXECUTED" | "BLOCKED" | "ERROR" | "UNMAPPED";
  latencyMs: number;
  prompt: string;
}

interface ExecutionLogPanelProps {
  lastEntry: ExecutionLogEntry | null;
  history: ExecutionLogEntry[];
  isSending: boolean;
  sentCount: number;
  simulateError: boolean;
  onToggleSimulateError: () => void;
  onClearHistory: () => void;
  sourceLabel: string;
}

const STATUS_BADGE = {
  EXECUTED: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  BLOCKED: "border-red-500/40 bg-red-500/15 text-red-300",
  ERROR: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  UNMAPPED: "border-neutral-700 bg-neutral-800 text-neutral-300",
} as const;

const STATUS_LABEL = {
  EXECUTED: "TERKIRIM",
  BLOCKED: "DITAHAN",
  ERROR: "ERROR MA2",
  UNMAPPED: "LOKAL UI",
} as const;

export function ExecutionLogPanel({
  lastEntry,
  history,
  isSending,
  sentCount,
  simulateError,
  onToggleSimulateError,
  onClearHistory,
  sourceLabel,
}: ExecutionLogPanelProps) {
  return (
    <footer className="flex flex-col gap-2.5 rounded-xl border border-neutral-800 bg-[#161920] px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-neutral-300">
          <Terminal className="size-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span className="font-medium">Indikator Perintah:</span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
              isSending
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <Send
              className={`size-3 ${isSending ? "animate-pulse" : ""}`}
              aria-hidden="true"
            />
            {isSending ? "Mengirim…" : `Terkirim: ${sentCount}`}
          </span>

          {lastEntry ? (
            <>
              <span
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${STATUS_BADGE[lastEntry.status]}`}
              >
                {lastEntry.status === "EXECUTED" ? (
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                ) : lastEntry.status === "BLOCKED" ||
                  lastEntry.status === "ERROR" ? (
                  <AlertCircle className="size-3" aria-hidden="true" />
                ) : null}
                {STATUS_LABEL[lastEntry.status]} · {lastEntry.latencyMs}ms
              </span>
              <code
                className={`truncate rounded bg-black/50 px-2 py-0.5 font-mono ${
                  lastEntry.status === "BLOCKED" ||
                  lastEntry.status === "ERROR"
                    ? "text-red-300"
                    : "text-amber-300"
                }`}
              >
                {lastEntry.prompt} {lastEntry.replyLine}
              </code>
            </>
          ) : (
            <span className="text-neutral-400">
              Tekan tombol, geser fader, atau putar Dim Wheel untuk melihat
              indikator perintah terkirim.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleSimulateError}
            className={
              simulateError
                ? "h-7 border-amber-500/60 bg-amber-500/15 px-2.5 text-[11px] text-amber-200 hover:bg-amber-500/25"
                : "h-7 border-neutral-700 bg-[#0d0f13] px-2.5 text-[11px] text-neutral-300 hover:bg-neutral-800"
            }
          >
            {simulateError ? "Simulasi Error MA2: ON" : "Simulasi Error MA2"}
          </Button>
          {history.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearHistory}
              className="h-7 px-2 text-[11px] text-neutral-400 hover:bg-neutral-800 hover:text-white"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Bersihkan
            </Button>
          )}
          <span className="font-mono text-[11px] text-neutral-400">
            {sourceLabel}
          </span>
        </div>
      </div>

      {lastEntry?.errorMessage && (
        <p className="rounded-lg border border-red-500/30 bg-red-950/40 px-3 py-1.5 text-[11px] text-red-200">
          {lastEntry.errorMessage}
        </p>
      )}

      {history.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-neutral-800/80 pt-2">
          {history.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1.5 rounded border border-neutral-800 bg-[#0d0f13] px-2 py-0.5 font-mono text-[11px] text-neutral-300"
            >
              <span className="text-neutral-500">{item.time}</span>
              <span className="text-amber-300">{item.controlName}</span>
              <span className="text-neutral-500">→</span>
              <span>{item.command}</span>
            </span>
          ))}
        </div>
      )}
    </footer>
  );
}
