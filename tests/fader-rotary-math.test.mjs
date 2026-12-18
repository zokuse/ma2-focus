import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clamp01,
  computeAbsoluteFaderValue,
  computeCenteredFillBounds,
  computeEncoderAngleDelta,
  computeRelativeFaderValue,
} from "../src/lib/fader-rotary-math.ts";

describe("fader-rotary-math", () => {
  it("clamps invalid or out-of-range values into [0, 1]", () => {
    assert.equal(clamp01(-0.3), 0);
    assert.equal(clamp01(1.4), 1);
    assert.equal(clamp01(Number.NaN), 0);
  });

  it("computes vertical and horizontal absolute fader ratios", () => {
    const vertical = computeAbsoluteFaderValue({
      clientX: 50,
      clientY: 125,
      rectLeft: 0,
      rectTop: 100,
      rectWidth: 40,
      rectHeight: 100,
      isHorizontal: false,
    });
    assert.equal(vertical, 0.75);

    const horizontal = computeAbsoluteFaderValue({
      clientX: 150,
      clientY: 50,
      rectLeft: 100,
      rectTop: 0,
      rectWidth: 200,
      rectHeight: 40,
      isHorizontal: true,
    });
    assert.equal(horizontal, 0.25);
  });

  it("computes relative fader movement with fine-mode scaling", () => {
    const coarse = computeRelativeFaderValue({
      startValue: 0.5,
      deltaX: 0,
      deltaY: -40,
      trackLength: 200,
      isHorizontal: false,
      fine: false,
    });
    assert.equal(coarse, 0.7);

    const fine = computeRelativeFaderValue({
      startValue: 0.5,
      deltaX: 0,
      deltaY: -40,
      trackLength: 200,
      isHorizontal: false,
      fine: true,
    });
    assert.equal(fine, 0.55);
  });

  it("computes centered fill bounds around midpoint 50%", () => {
    assert.deepEqual(computeCenteredFillBounds(0.8, false), {
      offsetPct: 50,
      sizePct: 30,
    });
    assert.deepEqual(computeCenteredFillBounds(0.2, false), {
      offsetPct: 20,
      sizePct: 30,
    });
  });

  it("handles rotary encoder wraparound across PI / -PI smoothly", () => {
    const clockwiseAcrossPi = computeEncoderAngleDelta({
      prevAngleRad: Math.PI - 0.1,
      nextAngleRad: -Math.PI + 0.1,
      fine: false,
    });
    assert.ok(
      Math.abs(clockwiseAcrossPi - 0.2 / (Math.PI * 2)) < 1e-6,
      `expected small positive wrap delta, got ${clockwiseAcrossPi}`,
    );

    const fineDelta = computeEncoderAngleDelta({
      prevAngleRad: 0,
      nextAngleRad: Math.PI / 2,
      fine: true,
    });
    assert.ok(Math.abs(fineDelta - 0.25 * 0.25) < 1e-6);
  });
});
