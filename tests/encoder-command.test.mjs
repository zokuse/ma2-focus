import test from "node:test";
import assert from "node:assert/strict";
import {
  DeltaAccumulator,
  formatMa2EncoderResolutionCommand,
  formatMa2RelativeAttributeCommand,
  formatPanTiltRelativeCommand,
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
    assert.equal(formatMa2RelativeAttributeCommand("Dim", 0.02), null);
  });

  await t.test("formats independent Pan/Tilt deltas without resetting the untouched axis", () => {
    assert.equal(
      formatPanTiltRelativeCommand(3.2, 0),
      'Attribute "Pan" At + 3.2',
    );
    assert.equal(
      formatPanTiltRelativeCommand(0, -1.5),
      'Attribute "Tilt" At - 1.5',
    );
    assert.equal(
      formatPanTiltRelativeCommand(2, -1),
      'Attribute "Pan" At + 2; Attribute "Tilt" At - 1',
    );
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

  await t.test("formats grandMA2 Assign Attribute encoderresolution command", () => {
    assert.equal(
      formatMa2EncoderResolutionCommand("normal"),
      "Assign Attribute * /encoderresolution=normal",
    );
    assert.equal(
      formatMa2EncoderResolutionCommand("fine"),
      "Assign Attribute * /encoderresolution=fine",
    );
    assert.equal(
      formatMa2EncoderResolutionCommand("ultra"),
      "Assign Attribute * /encoderresolution=ultra",
    );
  });
});
