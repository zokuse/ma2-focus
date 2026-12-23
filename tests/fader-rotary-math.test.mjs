import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MA2_ENCODER_CLICKS_PER_REV,
  clamp01,
  computeEncoderAngleDelta,
  consumeEncoderDetents,
} from "../src/lib/fader-rotary-math.ts";

describe("fader-rotary-math", () => {
  it("clamps invalid or out-of-range values into [0, 1]", () => {
    assert.equal(clamp01(-0.3), 0);
    assert.equal(clamp01(1.4), 1);
    assert.equal(clamp01(Number.NaN), 0);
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

  it("consumes discrete grandMA2 24-detent clicks without losing sub-click motion", () => {
    assert.equal(MA2_ENCODER_CLICKS_PER_REV, 24);
    let pending = 0;
    const clicks = [];
    // Each 6-degree step = 1/60 rev; 3 steps = 18 deg -> 1 click (15 deg) + 3 deg remaining
    for (let i = 0; i < 3; i++) {
      const step = consumeEncoderDetents({
        pendingNorm: pending,
        baseDeltaNorm: 6 / 360,
      });
      pending = step.remainingNorm;
      if (step.clicks !== 0) clicks.push(step.clicks);
    }
    assert.deepEqual(clicks, [1]);
    assert.ok(Math.abs(pending - 3 / 360) < 1e-9);

    const rev = consumeEncoderDetents({
      pendingNorm: 0,
      baseDeltaNorm: -32 / 360,
    });
    assert.equal(rev.clicks, -2);
    assert.ok(Math.abs(rev.remainingNorm - -2 / 360) < 1e-9);
  });
});
