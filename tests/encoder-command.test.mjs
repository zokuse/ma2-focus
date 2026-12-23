import test from "node:test";
import assert from "node:assert/strict";
import {
  DeltaAccumulator,
  formatEncoderValue,
  formatMa2RelativeAttributeCommand,
  getMa2EncoderClickUnits,
} from "../src/lib/encoder-command.ts";

test("encoder-command", async (t) => {
  await t.test("formats relative positive and negative MA2 At syntax with spaces", () => {
    assert.equal(
      formatMa2RelativeAttributeCommand("Dim", 2.5),
      'Attribute "Dim" At + 2.5',
    );
    assert.equal(
      formatMa2RelativeAttributeCommand("Pan", -4),
      'Attribute "Pan" At - 4',
    );
    assert.equal(
      formatMa2RelativeAttributeCommand("Dim", 0.02),
      'Attribute "Dim" At + 0.02',
    );
    assert.equal(
      formatMa2RelativeAttributeCommand("Pan", -0.05),
      'Attribute "Pan" At - 0.05',
    );
    assert.equal(formatMa2RelativeAttributeCommand("Dim", 0.004), null);
  });

  await t.test("DeltaAccumulator sums rapid bursts instead of dropping intermediate deltas", async () => {
    const acc = new DeltaAccumulator(25);
    const emitted = [];

    // First event at t=100 fires immediately
    acc.push("enc-1", 1.5, "Dim", (d, m) => emitted.push({ delta: d, meta: m }), 100);
    // Burst within 25ms window should sum (2.0 + 3.0 + 1.0 = 6.0)
    acc.push("enc-1", 2.0, "Dim", (d, m) => emitted.push({ delta: d, meta: m }), 105);
    acc.push("enc-1", 3.0, "Dim", (d, m) => emitted.push({ delta: d, meta: m }), 110);
    acc.push("enc-1", 1.0, "Dim", (d, m) => emitted.push({ delta: d, meta: m }), 115);

    await new Promise((r) => setTimeout(r, 45));
    acc.clearAll();

    assert.equal(emitted.length, 2);
    assert.equal(emitted[0].delta, 1.5);
    assert.equal(emitted[1].delta, 6.0);
  });

  await t.test("DeltaAccumulator.clearKey cancels only the target attribute queue", async () => {
    const acc = new DeltaAccumulator(25);
    const emitted = [];

    // Prime both channels so subsequent pushes queue into timers
    acc.push("attr:Pan", 1.0, "Pan", (d, m) => emitted.push({ delta: d, meta: m }), 100);
    acc.push("attr:Tilt", 1.0, "Tilt", (d, m) => emitted.push({ delta: d, meta: m }), 100);

    // Queue pending deltas on both
    acc.push("attr:Pan", 2.0, "Pan", (d, m) => emitted.push({ delta: d, meta: m }), 105);
    acc.push("attr:Tilt", 3.0, "Tilt", (d, m) => emitted.push({ delta: d, meta: m }), 105);

    // Reset Pan only — Tilt must still flush
    acc.clearKey("attr:Pan");
    await new Promise((r) => setTimeout(r, 45));
    acc.clearAll();

    assert.deepEqual(
      emitted.map((e) => `${e.meta}:${e.delta}`),
      ["Pan:1", "Tilt:1", "Tilt:3"],
    );
  });

  await t.test("formats encoder readouts as plain 1-decimal values with proper clamping", () => {
    assert.equal(formatEncoderValue("Dim", 0), "0.0");
    assert.equal(formatEncoderValue("Dim", 1), "1.0");
    assert.equal(formatEncoderValue("Dim", 87.54), "87.5");
    assert.equal(formatEncoderValue("Dim", 125), "100.0");
    assert.equal(formatEncoderValue("Dim", -12), "0.0");
    assert.equal(formatEncoderValue("Pan", -45.5), "-45.5");
    assert.equal(formatEncoderValue("Pan", 142.34), "142.3");
    assert.equal(formatEncoderValue("Pan", -0.02), "0.0");
    assert.equal(formatEncoderValue("Tilt", -135), "-135.0");
    assert.equal(formatEncoderValue("Tilt", 180), "135.0");
    assert.equal(formatEncoderValue("Zoom", undefined), "0.0");
  });

  await t.test("computes per-click grandMA2 step units matching 0.5% / 0.05% / micro", () => {
    assert.equal(getMa2EncoderClickUnits("Pan", "normal"), 2.7);
    assert.equal(getMa2EncoderClickUnits("Tilt", "normal"), 1.35);
    assert.equal(getMa2EncoderClickUnits("Dim", "normal"), 0.5);
    assert.equal(getMa2EncoderClickUnits("Pan", "fine"), 0.27);
    assert.equal(getMa2EncoderClickUnits("Tilt", "fine"), 0.14);
    assert.equal(getMa2EncoderClickUnits("Dim", "fine"), 0.05);
    assert.equal(getMa2EncoderClickUnits("Pan", "ultra"), 0.01);
  });
});
