import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isMatchingPointer,
  MultiNodeCoalescer,
  shouldAcceptPointerDown,
} from "../src/lib/pointer-input.ts";

describe("pointer-input", () => {
  it("accepts left mouse, touch, and pen when unlocked, and rejects right mouse or locked state", () => {
    assert.equal(shouldAcceptPointerDown("mouse", 0, false), true);
    assert.equal(shouldAcceptPointerDown("mouse", 2, false), false);
    assert.equal(shouldAcceptPointerDown("touch", 0, false), true);
    assert.equal(shouldAcceptPointerDown("pen", 0, false), true);
    assert.equal(shouldAcceptPointerDown("touch", 0, true), false);
  });

  it("matches only the owning pointerId during multi-touch drags", () => {
    assert.equal(isMatchingPointer(42, 42), true);
    assert.equal(isMatchingPointer(42, 43), false);
    assert.equal(isMatchingPointer(null, 42), false);
  });

  it("coalesces simultaneous multi-touch dispatches independently per node", () => {
    const coalescer = new MultiNodeCoalescer(35);
    const emitted = [];

    coalescer.dispatch("fader-1", "Exec 1 At 10", (v) => emitted.push(v), false, 100);
    coalescer.dispatch("fader-2", "Exec 2 At 20", (v) => emitted.push(v), false, 105);
    coalescer.dispatch("fader-1", "Exec 1 At 50", (v) => emitted.push(v), true, 110);
    coalescer.dispatch("fader-2", "Exec 2 At 80", (v) => emitted.push(v), true, 115);

    assert.deepEqual(emitted, [
      "Exec 1 At 10",
      "Exec 2 At 20",
      "Exec 1 At 50",
      "Exec 2 At 80",
    ]);
    coalescer.clearAll();
  });
});
