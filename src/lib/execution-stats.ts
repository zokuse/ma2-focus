export type ExecutionStatus = "EXECUTED" | "BLOCKED" | "ERROR" | "UNMAPPED";

export type ExecutionFilter = "all" | "success" | "error";

export interface ExecutionEntryLike {
  status: ExecutionStatus;
  latencyMs: number;
}

export interface ExecutionSummaryStats {
  total: number;
  executed: number;
  failedOrBlocked: number;
  avgLatencyMs: number;
}

export function summarizeExecutionLog(
  entries: readonly ExecutionEntryLike[],
): ExecutionSummaryStats {
  if (entries.length === 0) {
    return { total: 0, executed: 0, failedOrBlocked: 0, avgLatencyMs: 0 };
  }
  let executed = 0;
  let failedOrBlocked = 0;
  let latencySum = 0;
  for (const e of entries) {
    if (e.status === "EXECUTED") executed += 1;
    else if (e.status === "BLOCKED" || e.status === "ERROR") {
      failedOrBlocked += 1;
    }
    latencySum += e.latencyMs;
  }
  return {
    total: entries.length,
    executed,
    failedOrBlocked,
    avgLatencyMs: Math.round(latencySum / entries.length),
  };
}

export function filterExecutionLog<T extends ExecutionEntryLike>(
  entries: readonly T[],
  filter: ExecutionFilter,
): T[] {
  if (filter === "success") {
    return entries.filter((e) => e.status === "EXECUTED");
  }
  if (filter === "error") {
    return entries.filter(
      (e) => e.status === "BLOCKED" || e.status === "ERROR",
    );
  }
  return [...entries];
}

export function getRecentDistinctCommands<
  T extends { command: string; status: ExecutionStatus },
>(entries: readonly T[], limit = 6): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const e of entries) {
    if (e.status === "UNMAPPED") continue;
    if (seen.has(e.command)) continue;
    seen.add(e.command);
    out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}

export function recallHistoryCommand(
  commands: readonly string[],
  currentIndex: number,
  direction: "up" | "down",
): { nextIndex: number; value: string } {
  if (commands.length === 0) {
    return { nextIndex: -1, value: "" };
  }
  if (direction === "up") {
    const nextIdx = Math.min(commands.length - 1, currentIndex + 1);
    return { nextIndex: nextIdx, value: commands[nextIdx] ?? "" };
  }
  const nextIdx = currentIndex - 1;
  if (nextIdx < 0) {
    return { nextIndex: -1, value: "" };
  }
  return { nextIndex: nextIdx, value: commands[nextIdx] ?? "" };
}
