import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeButtonFeedbackStyles,
  resolveButtonPress,
  resolveButtonRelease,
} from "../src/lib/button-feedback.ts";

describe("button-feedback", () => {
  it("handles momentary press and release transitions", () => {
    const press = resolveButtonPress(0, 0, false);
    assert.deepEqual(press, {
      accepted: true,
      nextValue: 1,
      action: "press",
      isMomentary: true,
    });

    const release = resolveButtonRelease(0, true);
    assert.deepEqual(release, {
      accepted: true,
      nextValue: 0,
      action: "release",
    });

    assert.equal(resolveButtonRelease(0, false), null);
  });

  it("toggles latch/toggle buttons without releasing on pointer up", () => {
    const on = resolveButtonPress(2, 0, false);
    assert.equal(on?.action, "toggle-on");
    assert.equal(on?.nextValue, 1);

    assert.equal(resolveButtonRelease(2, true), null);

    const off = resolveButtonPress(2, 1, false);
    assert.equal(off?.action, "toggle-off");
    assert.equal(off?.nextValue, 0);
  });

  it("blocks button press when surface is locked", () => {
    assert.equal(resolveButtonPress(0, 0, true), null);
    assert.equal(resolveButtonPress(2, 0, true), null);
  });

  it("boosts background alpha, glow, and pressed scale when active or flashing", () => {
    const amber = { r: 0.98, g: 0.63, b: 0.11, a: 1 };
    const idle = computeButtonFeedbackStyles(amber, {
      hasBackground: true,
      hasOutline: true,
      outlineStyle: 0,
      isActive: false,
      isFlashing: false,
    });
    const pressed = computeButtonFeedbackStyles(amber, {
      hasBackground: true,
      hasOutline: true,
      outlineStyle: 0,
      isActive: true,
      isFlashing: false,
    });
    assert.equal(idle.transform, "scale(1)");
    assert.equal(pressed.transform, "scale(0.97)");
    assert.notEqual(idle.backgroundColor, pressed.backgroundColor);
  });
});
