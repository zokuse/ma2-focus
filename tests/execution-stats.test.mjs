import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterExecutionLog,
  getRecentDistinctCommands,
  recallHistoryCommand,
  summarizeExecutionLog,
} from "../src/lib/execution-stats.ts";

describe("execution-stats", () => {
  const sample = [
    { id: 1, status: "EXECUTED", latencyMs: 12 },
    { id: 2, status: "BLOCKED", latencyMs: 2 },
    { id: 3, status: "ERROR", latencyMs: 16 },
    { id: 4, status: "UNMAPPED", latencyMs: 2 },
  ];

  it("summarizes counts and rounded average latency", () => {
    assert.deepEqual(summarizeExecutionLog([]), {
      total: 0,
      executed: 0,
      failedOrBlocked: 0,
      avgLatencyMs: 0,
    });

    assert.deepEqual(summarizeExecutionLog(sample), {
      total: 4,
      executed: 1,
      failedOrBlocked: 2,
      avgLatencyMs: 8,
    });
  });

  it("filters execution entries by all, success, and error", () => {
    assert.equal(filterExecutionLog(sample, "all").length, 4);
    assert.deepEqual(
      filterExecutionLog(sample, "success").map((x) => x.id),
      [1],
    );
    assert.deepEqual(
      filterExecutionLog(sample, "error").map((x) => x.id),
      [2, 3],
    );
  });

  it("extracts recent distinct non-unmapped commands and recalls history with up/down", () => {
    const entries = [
      { id: 1, command: "Go Executor 1.1", status: "EXECUTED", latencyMs: 10 },
      { id: 2, command: "Local UI", status: "UNMAPPED", latencyMs: 1 },
      { id: 3, command: "Go Executor 1.1", status: "EXECUTED", latencyMs: 11 },
      { id: 4, command: "Executor 1.2 At 50", status: "EXECUTED", latencyMs: 12 },
    ];
    const recent = getRecentDistinctCommands(entries, 6);
    assert.deepEqual(
      recent.map((r) => r.command),
      ["Go Executor 1.1", "Executor 1.2 At 50"],
    );

    const cmds = recent.map((r) => r.command);
    const firstUp = recallHistoryCommand(cmds, -1, "up");
    assert.deepEqual(firstUp, { nextIndex: 0, value: "Go Executor 1.1" });
    const secondUp = recallHistoryCommand(cmds, firstUp.nextIndex, "up");
    assert.deepEqual(secondUp, { nextIndex: 1, value: "Executor 1.2 At 50" });
    const backDown = recallHistoryCommand(cmds, secondUp.nextIndex, "down");
    assert.deepEqual(backDown, { nextIndex: 0, value: "Go Executor 1.1" });
    const clearDown = recallHistoryCommand(cmds, backDown.nextIndex, "down");
    assert.deepEqual(clearDown, { nextIndex: -1, value: "" });
  });
});
