import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MOCK_CONNECTION_PROFILES } from "../src/lib/connection-status.ts";
import {
  dispatchMockTelnetCommand,
  scaleControlValue,
} from "../src/lib/mock-telnet-dispatcher.ts";
import { translateTelnetErrorToPlainLanguage } from "../src/lib/plain-error-messages.ts";

describe("mock-telnet-dispatcher", () => {
  const profile = MOCK_CONNECTION_PROFILES[0];

  it("scales normalized [0..1] fader values to custom value_scale ranges", () => {
    assert.equal(scaleControlValue(0.5, { min: 0, max: 100, decimals: 0 }), 50);
    assert.equal(
      scaleControlValue(0.25, { min: -100, max: 100, decimals: 1 }),
      -50,
    );
  });

  it("executes mapped command over mock Telnet when connected", async () => {
    const res = await dispatchMockTelnetCommand({
      connectionState: "connected",
      profile,
      controlKey: "exec-1-fader",
      controlName: "fader 1",
      command: "Executor 1.1 At 80",
      rawValue: 0.8,
    });
    assert.equal(res.ok, true);
    assert.equal(res.status, "EXECUTED");
    assert.equal(res.replyLine, "Executing : Executor 1.1 At 80");
    assert.equal(res.prompt, profile.prompt);
  });

  it("blocks dispatch when Telnet session is disconnected or failed", async () => {
    const res = await dispatchMockTelnetCommand({
      connectionState: "failed",
      profile,
      controlKey: "btn-clear",
      controlName: "button CLEAR",
      command: "Lua 'gma.canbus.hardkey(105,true,false)'",
      rawValue: 1,
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, "BLOCKED");
    assert.ok(res.errorMessage);
  });

  it("surfaces grandMA2 Error #14 cleanly when simulated console error is active", async () => {
    const res = await dispatchMockTelnetCommand({
      connectionState: "connected",
      profile,
      controlKey: "exec-99",
      controlName: "button 99.1",
      command: "Go Executor 1.99",
      rawValue: 1,
      simulateConsoleError: true,
      translateError: translateTelnetErrorToPlainLanguage,
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, "ERROR");
    assert.match(res.replyLine, /Error #14/);
    assert.equal(res.plainError?.title, "Executor atau Objek Tidak Ditemukan");
  });
});
