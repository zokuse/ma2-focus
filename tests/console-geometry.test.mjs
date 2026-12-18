import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeControlBoxStyle,
  computeSurfaceScale,
  flattenLayoutControls,
} from "../src/lib/console-geometry.ts";
import { MOCK_CONSOLE_LAYOUTS } from "../src/lib/mock-console-layout.ts";

describe("console-geometry", () => {
  it("computes proportional scale in fit mode without overflowing width or height", () => {
    const metrics = computeSurfaceScale(1280, 600, 2560, 1600, "fit");
    assert.equal(metrics.scale, 600 / 1600);
    assert.equal(metrics.scaledWidth, 960);
    assert.equal(metrics.scaledHeight, 600);
  });

  it("computes width-first scale in width mode", () => {
    const metrics = computeSurfaceScale(1280, 600, 2560, 1600, "width");
    assert.equal(metrics.scale, 0.5);
    assert.equal(metrics.scaledWidth, 1280);
    assert.equal(metrics.scaledHeight, 800);
  });

  it("flattens parent-relative TouchOSC frames into absolute coordinates", () => {
    const preset = MOCK_CONSOLE_LAYOUTS[0];
    const controls = flattenLayoutControls(preset.root);
    assert.ok(controls.length > 50, "expected controls in MMG MA2 preset");

    const cmdClear = controls.find((c) => c.name === "button CLEAR");
    assert.ok(cmdClear, "expected button CLEAR");
    // root (0,0) + CMD (20,20) + group (714,1432) + btn (0,0) = (734, 1452)
    assert.equal(cmdClear.positionX, 734);
    assert.equal(cmdClear.positionY, 1452);
    assert.equal(cmdClear.width, 162);
    assert.equal(cmdClear.height, 112);
    assert.equal(cmdClear.interactive, true);
  });

  it("maps shape=2 to circular border radius and shape=1 to cornerRadius", () => {
    const rectStyle = computeControlBoxStyle(
      { x: 10, y: 20, w: 100, h: 50 },
      10,
      1,
    );
    assert.equal(rectStyle.left, "10px");
    assert.equal(rectStyle.top, "20px");
    assert.equal(rectStyle.width, "100px");
    assert.equal(rectStyle.height, "50px");
    assert.equal(rectStyle.borderRadius, "10px");

    const circleStyle = computeControlBoxStyle(
      { x: 1860, y: 196, w: 396, h: 396 },
      1,
      2,
    );
    assert.equal(circleStyle.borderRadius, "9999px");
  });
});
