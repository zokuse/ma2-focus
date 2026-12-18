import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterExecutionLog,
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
});
