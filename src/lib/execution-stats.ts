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
