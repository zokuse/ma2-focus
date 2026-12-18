"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  RotateCcw,
  Send,
  Terminal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  filterExecutionLog,
  getRecentDistinctCommands,
  recallHistoryCommand,
  summarizeExecutionLog,
  type ExecutionFilter,
} from "@/lib/execution-stats";
import type { PlainLanguageError } from "@/lib/plain-error-messages";

export interface ExecutionLogEntry {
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

interface ExecutionLogPanelProps {
  lastEntry: ExecutionLogEntry | null;
  history: ExecutionLogEntry[];
  isSending: boolean;
  sentCount: number;
  simulateError: boolean;
  activePrompt: string;
  onSendManualCommand: (command: string) => void;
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
  activePrompt,
  onSendManualCommand,
  onToggleSimulateError,
  onClearHistory,
  sourceLabel,
}: ExecutionLogPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<ExecutionFilter>("all");
  const [manualCmd, setManualCmd] = useState("");
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const stats = useMemo(() => summarizeExecutionLog(history), [history]);
  const recentCommands = useMemo(
    () => getRecentDistinctCommands(history, 6),
    [history],
  );
  const recentCommandStrings = useMemo(
    () => recentCommands.map((c) => c.command),
    [recentCommands],
  );
  const filteredRows = useMemo(
    () => filterExecutionLog(history, filter),
    [history, filter],
  );

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCmd.trim();
    if (!trimmed) return;
    onSendManualCommand(trimmed);
    setManualCmd("");
    setHistoryIdx(-1);
  };

  const handleCopyCommand = async (id: number, command: string) => {
    try {
      await navigator.clipboard?.writeText(command);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1000);
    } catch {
      // Ignore clipboard rejection in restricted contexts
    }
  };

  return (
    <section
      aria-label="Panel status eksekusi perintah Telnet"
      className="flex flex-col gap-2.5 rounded-xl border border-neutral-800 bg-[#161920] px-4 py-3 text-xs"
    >
      {/* Top status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-neutral-300">
          <Terminal className="size-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span className="font-medium">Status Eksekusi:</span>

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
              Tekan tombol, geser fader, atau gunakan Command Line di panel
              detail.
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
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="h-7 border border-neutral-700 bg-[#0d0f13] px-2.5 text-[11px] text-neutral-100 hover:bg-neutral-800 hover:text-white"
          >
            {expanded ? (
              <>
                Tutup Detail
                <ChevronUp className="size-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Detail Eksekusi ({history.length})
                <ChevronDown className="size-3.5" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </div>

      {(lastEntry?.plainError || lastEntry?.errorMessage) && (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-lg border border-red-500/35 bg-red-950/40 px-3.5 py-2.5 text-[11px] text-red-100"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0 text-red-300"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-semibold text-red-200">
                {lastEntry.plainError?.title ?? "Kendala Pengiriman Perintah"}
              </p>
              <p className="mt-0.5 text-red-100/90">
                {lastEntry.plainError?.explanation ?? lastEntry.errorMessage}
              </p>
              {lastEntry.plainError?.actionHint && (
                <p className="mt-1 text-amber-200">
                  Saran: {lastEntry.plainError.actionHint}
                </p>
              )}
              {lastEntry.plainError?.technicalDetail && (
                <details className="mt-1 text-neutral-400">
                  <summary className="cursor-pointer select-none hover:text-neutral-200">
                    Detail teknis
                  </summary>
                  <code className="mt-1 block rounded bg-black/50 px-2 py-1 font-mono text-[10px] text-neutral-300">
                    {lastEntry.plainError.technicalDetail}
                  </code>
                </details>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Always-visible recent commands strip with one-click replay & copy */}
      {recentCommands.length > 0 && (
        <div
          aria-label="Riwayat perintah terakhir"
          className="flex flex-wrap items-center gap-1.5 border-t border-neutral-800/80 pt-2"
        >
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-400">
            <History className="size-3.5 text-amber-400" aria-hidden="true" />
            Terakhir:
          </span>
          {recentCommands.map((item) => (
            <div
              key={item.id}
              className="inline-flex items-center overflow-hidden rounded-md border border-neutral-800 bg-[#0d0f13] font-mono text-[11px]"
            >
              <button
                type="button"
                title={`Kirim ulang: ${item.command}`}
                onClick={() => onSendManualCommand(item.command)}
                className="inline-flex items-center gap-1.5 px-2 py-1 text-neutral-200 transition-colors hover:bg-neutral-800/80 hover:text-amber-200"
              >
                <span
                  className={`size-1.5 rounded-full ${
                    item.status === "EXECUTED"
                      ? "bg-emerald-400"
                      : "bg-red-400"
                  }`}
                />
                <span className="text-neutral-500">{item.time}</span>
                <span className="max-w-[220px] truncate">{item.command}</span>
                <RotateCcw
                  className="size-3 text-neutral-500"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                aria-label={`Salin perintah ${item.command}`}
                onClick={() => handleCopyCommand(item.id, item.command)}
                className="border-l border-neutral-800 px-1.5 py-1 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
              >
                {copiedId === item.id ? (
                  <Check className="size-3 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="size-3" aria-hidden="true" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Expanded execution status drawer */}
      {expanded && (
        <div className="flex flex-col gap-3 border-t border-neutral-800 pt-3">
          {/* Telemetry summary & filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span className="rounded border border-neutral-800 bg-[#0d0f13] px-2.5 py-1 text-neutral-300">
                Total: <strong className="text-white">{stats.total}</strong>
              </span>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                Berhasil: <strong>{stats.executed}</strong>
              </span>
              <span className="rounded border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-red-300">
                Ditahan/Error: <strong>{stats.failedOrBlocked}</strong>
              </span>
              <span className="rounded border border-neutral-800 bg-[#0d0f13] px-2.5 py-1 text-neutral-300">
                Latensi rata-rata:{" "}
                <strong className="text-amber-300">
                  {stats.avgLatencyMs}ms
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1">
              {(
                [
                  ["all", "Semua"],
                  ["success", "Terkirim"],
                  ["error", "Gagal / Ditahan"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    filter === key
                      ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
                      : "border-neutral-800 bg-[#0d0f13] text-neutral-400 hover:text-neutral-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Telnet Command Line test input */}
          <form
            onSubmit={handleManualSubmit}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 bg-[#0d0f13] px-3 py-2"
          >
            <span className="font-mono text-[11px] text-amber-400">
              {activePrompt}
            </span>
            <label htmlFor="manual-telnet-cmd" className="sr-only">
              Perintah Telnet manual
            </label>
            <input
              id="manual-telnet-cmd"
              type="text"
              value={manualCmd}
              onChange={(e) => {
                setManualCmd(e.target.value);
                setHistoryIdx(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = recallHistoryCommand(
                    recentCommandStrings,
                    historyIdx,
                    "up",
                  );
                  setHistoryIdx(next.nextIndex);
                  setManualCmd(next.value);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = recallHistoryCommand(
                    recentCommandStrings,
                    historyIdx,
                    "down",
                  );
                  setHistoryIdx(next.nextIndex);
                  setManualCmd(next.value);
                }
              }}
              placeholder="Uji perintah Telnet (↑/↓ riwayat), mis. Fixture 1 Thru 10 At Full"
              className="min-w-[200px] flex-1 bg-transparent font-mono text-xs text-white placeholder:text-neutral-500 focus:outline-none"
            />
            <Button
              type="submit"
              size="sm"
              className="h-7 bg-amber-500 px-3 text-[11px] font-semibold text-black hover:bg-amber-400"
            >
              Kirim Cmd
            </Button>
          </form>

          {/* Execution history table */}
          {filteredRows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-neutral-800 px-4 py-6 text-center text-neutral-400">
              Belum ada riwayat eksekusi pada filter ini.
            </p>
          ) : (
            <div className="max-h-56 overflow-auto rounded-lg border border-neutral-800 bg-[#0d0f13]">
              <table className="w-full border-collapse text-left font-mono text-[11px]">
                <thead className="sticky top-0 bg-[#14171f] text-neutral-400">
                  <tr>
                    <th className="px-3 py-2 font-medium">Waktu</th>
                    <th className="px-3 py-2 font-medium">Kontrol</th>
                    <th className="px-3 py-2 font-medium">Perintah</th>
                    <th className="px-3 py-2 font-medium">Respons Konsol</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/70">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.02]">
                      <td className="whitespace-nowrap px-3 py-1.5 text-neutral-500">
                        {row.time}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-amber-300">
                        {row.controlName}
                      </td>
                      <td className="px-3 py-1.5 text-neutral-200">
                        {row.command}
                      </td>
                      <td className="px-3 py-1.5 text-neutral-400">
                        {row.prompt} {row.replyLine}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        <span
                          className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[row.status]}`}
                        >
                          {STATUS_LABEL[row.status]} ({row.latencyMs}ms)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end font-mono text-[11px] text-neutral-500">
            {sourceLabel}
          </div>
        </div>
      )}
    </section>
  );
}
