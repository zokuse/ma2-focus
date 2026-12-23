import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMa2FixtureSelectionCommand,
  createDefaultShowfileData,
  createEmptyPositionPresets,
  createEmptyShowfileData,
  getFixtureKey,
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
    // grandMA2 Layout View Y-down: center_y=-5 (102) renders above center_y=5 (101)
    assert.ok(parsed.fixtures[1].y < parsed.fixtures[0].y);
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
    assert.equal(buildMa2FixtureSelectionCommand(fixtures, []), "Clear Selection");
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

  await t.test("decodes XML entities, handles self-closing tags, id vs index, and Fixture/Channel coexistence", () => {
    const xml = `
      <MA>
        <Layer name="Mix &amp; Match">
          <Fixture fixture_id="1" name="Beam &quot;A&quot;" />
          <Fixture channel_id="1" name="Dimmer &amp; Front" />
        </Layer>
        <LayoutData name="Stage &lt;Main&gt;">
          <SubFixtures>
            <LayoutSubFix center_x="0" center_y="0"><Subfixture fix_id="1" /></LayoutSubFix>
            <LayoutSubFix center_x="5" center_y="0"><Subfixture cha_id="1" /></LayoutSubFix>
          </SubFixtures>
        </LayoutData>
        <Preset id="3" name="Solo &amp; Center" />
        <Group index="0" name="All &amp; Wash" />
      </MA>
    `;
    const parsed = parseMa2XmlExport(xml);
    assert.equal(parsed.layoutName, "Stage <Main>");
    assert.equal(parsed.fixtures.length, 2);
    const fix = parsed.fixtures.find((f) => f.kind === "fixture");
    const cha = parsed.fixtures.find((f) => f.kind === "channel");
    assert.equal(fix?.name, 'Beam "A"');
    assert.equal(fix?.layer, "Mix & Match");
    assert.equal(cha?.name, "Dimmer & Front");
    assert.deepEqual(parsed.presets, [{ id: 3, name: "Solo & Center" }]);
    assert.deepEqual(parsed.groups, [{ id: 1, name: "All & Wash" }]);

    // Composite key selection keeps Fixture 1 and Channel 1 separate
    assert.equal(
      buildMa2FixtureSelectionCommand(parsed.fixtures, [
        getFixtureKey(fix),
        getFixtureKey(cha),
      ]),
      "Fixture 1 + Channel 1",
    );
  });

  await t.test("handles real MA2 Group-wrapped layouts, self-closing empty Layers, colors, and Texts", () => {
    const patchXml = `
      <MA>
        <Layer index="0" name="Auto-Created" />
        <Layer index="1" name="BEAM">
          <Fixture index="0" name="Sharpy 1" fixture_id="1001">
            <FixtureType name="29 Sharpy Standard Lamp on"><No>29</No></FixtureType>
          </Fixture>
        </Layer>
      </MA>
    `;
    const patch = parseMa2XmlExport(patchXml);
    const meta = patch.patchNames.get("fixture:1001");
    assert.equal(meta?.layer, "BEAM");
    assert.equal(meta?.name, "Sharpy 1");
    assert.equal(meta?.fixtureType, "Sharpy Standard Lamp on");

    const layoutXml = `
      <MA>
        <Info showfile="njp hariring onoff_show_v1" />
        <Group index="0" name="ALL LIGHT">
          <LayoutData index="0">
            <SubFixtures>
              <LayoutSubFix center_x="-10" center_y="-17" border_color="00ff7f" background_color="00ff7f">
                <image />
                <Subfixture fix_id="1001" />
              </LayoutSubFix>
              <LayoutSubFix center_x="10" center_y="-10" background_color="00000000">
                <image />
                <Subfixture fix_id="3009" />
              </LayoutSubFix>
            </SubFixtures>
            <Texts>
              <LayoutElement center_x="-15" center_y="-17" text="BEAM" />
            </Texts>
          </LayoutData>
        </Group>
      </MA>
    `;
    const layout = parseMa2XmlExport(layoutXml);
    assert.equal(layout.showfileName, "njp hariring onoff_show_v1");
    assert.equal(layout.layoutName, "ALL LIGHT");
    // Layout wrapper <Group> must NOT leak into Group pool list
    assert.equal(layout.groups.length, 0);
    assert.equal(layout.fixtures[0].color, "#00ff7f");
    assert.equal(layout.fixtures[1].color, "#f59e0b");
    assert.equal(layout.texts.length, 1);
    assert.equal(layout.texts[0].text, "BEAM");
    assert.ok(layout.texts[0].x < layout.fixtures[0].x);
  });

  await t.test("extracts fixtureKeys from real MA2 Preset and Group XML", () => {
    const xml = `
      <MA>
        <Preset index="0" name="DEFAULT">
          <Values>
            <Channels>
              <PresetValue Value="-8.9"><Channel fixture_id="1001" attribute_name="PAN" /></PresetValue>
              <PresetValue Value="53.9"><Channel fixture_id="1001" attribute_name="TILT" /></PresetValue>
              <PresetValue Value="-1.7"><Channel fixture_id="1002" attribute_name="PAN" /></PresetValue>
            </Channels>
          </Values>
        </Preset>
        <Group index="0" name="BEAM">
          <Subfixtures>
            <Subfixture fix_id="1002" />
            <Subfixture fix_id="1001" />
            <Subfixture fix_id="1002" />
          </Subfixtures>
        </Group>
      </MA>
    `;
    const parsed = parseMa2XmlExport(xml);
    assert.deepEqual(parsed.presets[0].fixtureKeys, ["fixture:1001", "fixture:1002"]);
    assert.deepEqual(parsed.groups[0].fixtureKeys, ["fixture:1002", "fixture:1001"]);
  });
});
