import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateControlDispatch,
  getConnectionStatusMeta,
  MOCK_CONNECTION_PROFILES,
} from "../src/lib/connection-status.ts";

describe("connection-status", () => {
  const profile = MOCK_CONNECTION_PROFILES[0];

  it("allows command dispatch only when state is connected", () => {
    assert.equal(getConnectionStatusMeta("connected", profile).canSendCommands, true);
    assert.equal(getConnectionStatusMeta("disconnected", profile).canSendCommands, false);
    assert.equal(getConnectionStatusMeta("reconnecting", profile).canSendCommands, false);
    assert.equal(getConnectionStatusMeta("failed", profile).canSendCommands, false);
  });

  it("blocks Telnet commands when connection is not ready and explains why", () => {
    const blocked = evaluateControlDispatch("disconnected", "Executor 1.1 At 80");
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.status, "BLOCKED");
    assert.match(blocked.message, /dibatalkan/i);

    const allowed = evaluateControlDispatch("connected", "Executor 1.1 At 80");
    assert.equal(allowed.allowed, true);
    assert.equal(allowed.status, "EXECUTED");
    assert.equal(allowed.message, "Executing : Executor 1.1 At 80");
  });

  it("marks controls without a mapped command as UNMAPPED even when disconnected", () => {
    const unmapped = evaluateControlDispatch("disconnected", undefined);
    assert.equal(unmapped.allowed, true);
    assert.equal(unmapped.status, "UNMAPPED");
  });
});
