import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMa2FixtureSelectionCommand,
  computeUniformLayoutStage,
  createDefaultShowfileData,
  createEmptyPositionPresets,
  createEmptyShowfileData,
  parseMa2ListLines,
  parseMa2XmlExport,
} from "../src/lib/showfile-store.ts";

test("showfile-store", async (t) => {
  await t.test("provides initial default rig, groups, and 120 position preset slots", () => {
    const data = createDefaultShowfileData();
    assert.equal(data.layouts.length, 1);
    assert.equal(data.layouts[0].fixtures.length, 20);
    assert.equal(data.positionPresets.length, 120);
    assert.equal(data.positionPresets[0].occupied, true);
    assert.equal(data.positionPresets[25].occupied, false);
  });

  await t.test("parses grandMA2 Telnet List lines for presets, groups, and fixtures", () => {
    const presetRaw = `
      List Preset 2.1 Thru 2.5
      2.1 "Home Open"
      Preset 2.2 : Lead Vocal
      2.4   "Drum Riser"   Selective
      [Fixture]>
    `;
    const presets = parseMa2ListLines("preset", presetRaw);
    assert.deepEqual(presets, [
      { id: 1, name: "Home Open" },
      { id: 2, name: "Lead Vocal" },
      { id: 4, name: "Drum Riser" },
    ]);

    const groupRaw = `
      1001 "All Beams"
      Group 1002 : Back Truss
    `;
    const groups = parseMa2ListLines("group", groupRaw);
    assert.deepEqual(groups, [
      { id: 1001, name: "All Beams" },
      { id: 1002, name: "Back Truss" },
    ]);
  });

  await t.test("parses real MA2 Layout <Subfixture> and Patch <Layer><Fixture> XML", () => {
    const xml = `
      <MA>
        <Layer name="Back Truss">
          <Fixture fixture_id="101" name="Pointe L1">
            <FixtureType name="1 Robe Pointe" />
          </Fixture>
          <Fixture fixture_id="102" name="Pointe R1" />
        </Layer>
        <LayoutData index="0" name="Festival Stage">
          <SubFixtures>
            <LayoutSubFix center_x="-10" center_y="5">
              <Subfixture fix_id="101" />
            </LayoutSubFix>
            <LayoutSubFix center_x="10" center_y="-5">
              <Subfixture fix_id="102" />
            </LayoutSubFix>
          </SubFixtures>
        </LayoutData>
        <Preset index="0" name="Center X" />
        <Group index="0" name="Front Spots" />
      </MA>
    `;
    const parsed = parseMa2XmlExport(xml);
    assert.equal(parsed.layoutName, "Festival Stage");
    assert.equal(parsed.aspectRatio, 2);
    assert.equal(parsed.fixtures.length, 2);
    assert.equal(parsed.fixtures[0].id, 101);
    assert.equal(parsed.fixtures[0].name, "Pointe L1");
    assert.equal(parsed.fixtures[0].layer, "Back Truss");
    assert.equal(parsed.fixtures[0].fixtureType, "Robe Pointe");
    assert.ok(parsed.fixtures[0].x < parsed.fixtures[1].x);
    assert.ok(parsed.fixtures[0].y < parsed.fixtures[1].y);
    assert.deepEqual(parsed.presets, [{ id: 1, name: "Center X" }]);
    assert.deepEqual(parsed.groups, [{ id: 1, name: "Front Spots" }]);

    // Single-row layout should center vertically at y=50 rather than pinning to top edge
    const singleRowXml = `
      <MA>
        <LayoutData index="0" name="Truss">
          <SubFixtures>
            <LayoutSubFix center_x="-4" center_y="3"><Subfixture fix_id="1" /></LayoutSubFix>
            <LayoutSubFix center_x="4" center_y="3"><Subfixture fix_id="2" /></LayoutSubFix>
          </SubFixtures>
        </LayoutData>
      </MA>
    `;
    const singleRow = parseMa2XmlExport(singleRowXml);
    assert.equal(singleRow.fixtures[0].y, 50);
    assert.equal(singleRow.fixtures[1].y, 50);
  });

  await t.test("builds grandMA2 Fixture/Channel selection commands without semicolons", () => {
    const fixtures = [
      { id: 101, kind: "fixture" },
      { id: 102, kind: "fixture" },
      { id: 103, kind: "fixture" },
      { id: 105, kind: "fixture" },
      { id: 5, kind: "channel" },
    ];
    assert.equal(buildMa2FixtureSelectionCommand(fixtures, []), "ClearSelection");
    assert.equal(buildMa2FixtureSelectionCommand(fixtures, [101]), "Fixture 101");
    assert.equal(
      buildMa2FixtureSelectionCommand(fixtures, [101, 102, 103, 105]),
      "Fixture 101 Thru 103 + 105",
    );
    assert.equal(buildMa2FixtureSelectionCommand(fixtures, [5]), "Channel 5");
    assert.ok(
      !buildMa2FixtureSelectionCommand(fixtures, [101, 102]).includes(";"),
    );

    const channelXml = `
      <MA>
        <Layer name="Conv">
          <Fixture channel_id="5" name="Front Wash 5" />
        </Layer>
        <LayoutData index="0" name="Stage">
          <SubFixtures>
            <LayoutSubFix center_x="0" center_y="0">
              <Subfixture cha_id="5" />
            </LayoutSubFix>
          </SubFixtures>
        </LayoutData>
      </MA>
    `;
    const parsedCha = parseMa2XmlExport(channelXml);
    assert.equal(parsedCha.fixtures[0].kind, "channel");
    assert.equal(parsedCha.fixtures[0].name, "Front Wash 5");

    const emptySlots = createEmptyPositionPresets(120);
    assert.equal(emptySlots.length, 120);
    assert.ok(emptySlots.every((p) => !p.occupied && p.name === ""));

    const emptyShow = createEmptyShowfileData();
    assert.equal(emptyShow.groups.length, 0);
    assert.equal(emptyShow.layouts[0].fixtures.length, 0);
  });

  await t.test("computes uniform square tile stage dimensions to prevent overlaps", () => {
    const denseRow = Array.from({ length: 8 }, (_, i) => ({
      id: 4001 + i,
      x: 52 + i * 5.2,
      y: 52,
    }));
    const secondRow = Array.from({ length: 4 }, (_, i) => ({
      id: 5001 + i,
      x: 60 + i * 5.2,
      y: 65,
    }));
    const all = [...denseRow, ...secondRow];
    const stage = computeUniformLayoutStage(all);

    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const dxPx = (Math.abs(all[i].x - all[j].x) / 100) * stage.widthPx;
        const dyPx = (Math.abs(all[i].y - all[j].y) / 100) * stage.heightPx;
        const overlapX = dxPx < stage.tilePx;
        const overlapY = dyPx < stage.tilePx;
        assert.equal(overlapX && overlapY, false);
      }
    }
  });
});
