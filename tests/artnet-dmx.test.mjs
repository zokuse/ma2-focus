/* global Buffer, Uint8Array */
import test from "node:test";
import assert from "node:assert/strict";
import { ARTNET_OPCODE_DMX, parseArtDmxPacket } from "../server/artnet-listener.mjs";
import {
  decodeFixtureDmx,
  findMatchingPresetName,
  parseMa2AttributeEncoderResolution,
  parseMa2AttributeEncoderResolutions,
  parseMa2AttributePresetType,
  parseMa2ChannelFunctionRange,
  parseMa2ChannelFunctionsList,
  parseMa2ChannelSetsList,
  parseMa2ChannelTypesList,
  parseMa2FixtureTypesXml,
  parseMa2SubFixtureListProps,
  parseMa2XmlExport,
} from "../src/lib/showfile-store.ts";

function buildArtDmxPacket(universe, dmxBytes) {
  const buf = Buffer.alloc(18 + dmxBytes.length);
  buf.write("Art-Net\0", 0, 8, "ascii");
  buf.writeUInt16LE(ARTNET_OPCODE_DMX, 8);
  buf.writeUInt16BE(14, 10);
  buf[14] = universe & 0xff;
  buf[15] = (universe >> 8) & 0x7f;
  buf.writeUInt16BE(dmxBytes.length, 16);
  Buffer.from(dmxBytes).copy(buf, 18);
  return buf;
}

test("parseArtDmxPacket parses valid ArtDmx frames and rejects garbage", () => {
  assert.equal(parseArtDmxPacket(Buffer.from("not-artnet")), null);
  assert.equal(parseArtDmxPacket(Buffer.alloc(10)), null);

  const pkt = buildArtDmxPacket(258, [0, 128, 255, 64]);
  const parsed = parseArtDmxPacket(pkt);
  assert.ok(parsed);
  assert.equal(parsed.universe, 258);
  assert.deepEqual(Array.from(parsed.data), [0, 128, 255, 64]);
});

test("parseMa2FixtureTypesXml and decodeFixtureDmx map Dim, 16-bit Pan/Tilt, and RGB", () => {
  const ftXml = `
    <MA>
      <FixtureType name="1 Beam 230">
        <ChannelType attribute="PAN" coarse="1" fine="2">
          <ChannelFunction from_phys="-270" to_phys="270" />
        </ChannelType>
        <ChannelType attribute="TILT" coarse="3" fine="4">
          <ChannelFunction from_phys="-135" to_phys="135" />
        </ChannelType>
        <ChannelType attribute="DIM" coarse="5" />
        <ChannelType attribute="COLORRGB1" coarse="6" />
        <ChannelType attribute="COLORRGB2" coarse="7" />
        <ChannelType attribute="COLORRGB3" coarse="8" />
      </FixtureType>
    </MA>
  `;
  const map = parseMa2FixtureTypesXml(ftXml);
  const channels = map.get("beam 230");
  assert.ok(channels);
  assert.equal(channels.dim, 5);
  assert.equal(channels.pan, 1);
  assert.equal(channels.panFine, 2);
  assert.equal(channels.tilt, 3);
  assert.equal(channels.tiltFine, 4);
  assert.equal(channels.red, 6);
  assert.equal(channels.green, 7);
  assert.equal(channels.blue, 8);

  const uni0 = new Uint8Array(512);
  // Fixture starts at Universe 1, Address 10 -> zero-based index 9 in Art-Net Universe 0
  uni0[9] = 128; // Pan coarse (~center)
  uni0[10] = 0; // Pan fine
  uni0[11] = 255; // Tilt coarse (max +135)
  uni0[12] = 255; // Tilt fine
  uni0[13] = 255; // Dimmer 100%
  uni0[14] = 255; // R
  uni0[15] = 128; // G
  uni0[16] = 0; // B

  const live = decodeFixtureDmx(
    { dmxUniverse: 1, dmxAddress: 10, dmxChannels: channels },
    new Map([[0, uni0]]),
    -1,
  );
  assert.ok(live);
  assert.equal(live.dim, 100);
  assert.equal(live.tilt, 135);
  assert.equal(live.color, "#ff8000");
  assert.ok(typeof live.pan === "number" && Math.abs(live.pan) < 2);
});

test("parseMa2XmlExport extracts DMX patch address (universe.address)", () => {
  const patchXml = `
    <MA>
      <Layer name="Truss">
        <Fixture fixture_id="101" name="Beam 1">
          <FixtureType name="1 Beam 230" />
          <SubFixture index="0">
            <Patch><Address>2.017</Address></Patch>
          </SubFixture>
        </Fixture>
      </Layer>
    </MA>
  `;
  const parsed = parseMa2XmlExport(patchXml);
  const meta = parsed.patchNames.get("fixture:101");
  assert.ok(meta);
  assert.equal(meta.dmxUniverse, 2);
  assert.equal(meta.dmxAddress, 17);
});

test("parseMa2FixtureTypesXml indexes by mode and <No> (real grandMA2 3.9.61 format)", () => {
  const patchXml = `
    <MA>
      <Layer name="BEAM">
        <Fixture fixture_id="1001" name="BEAM">
          <FixtureType name="5 Xmlite LLP400 Extended 19ch">
            <No>5</No>
          </FixtureType>
          <SubFixture index="0">
            <Patch><Address>1</Address></Patch>
          </SubFixture>
        </Fixture>
      </Layer>
    </MA>
  `;
  const ftXml = `
    <MA>
      <FixtureType index="4" name="Xmlite LLP400" mode="Extended 19ch">
        <ChannelType attribute="DIM" coarse="3" />
        <ChannelType attribute="PAN" coarse="13" fine="14" />
        <ChannelType attribute="TILT" coarse="15" fine="16" />
      </FixtureType>
    </MA>
  `;
  const patch = parseMa2XmlExport(patchXml);
  const meta = patch.patchNames.get("fixture:1001");
  assert.ok(meta);
  assert.equal(meta.fixtureTypeNo, 5);
  assert.equal(meta.dmxUniverse, 1);
  assert.equal(meta.dmxAddress, 1);

  const ftMap = parseMa2FixtureTypesXml(ftXml);
  assert.equal(ftMap.get("#5")?.dim, 3);
  assert.equal(ftMap.get("xmlite llp400 extended 19ch")?.pan, 13);
  assert.equal(ftMap.get("xmlite llp400")?.tilt, 15);
});

test("parseMa2SubFixtureListProps and decodeFixtureDmx apply PanOffset/TiltOffset, DMX invert, and Swap", () => {
  const listOut = [
    "Executing : List",
    "                FixId  ChaId  Name  FixtureType                    Patch   ReacttoMaster  PanDMXInvert  TiltDMXInvert  PanEnc.Invert  TiltEnc.Invert  PanOffset  TiltOffset  Swap  BitmapDisable  Color",
    "SubFixture 1001 1001   -      BEAM  5 Xmlite LLP400 Extended 19ch   1.001  On             Off           Off            Off            Off             180.00     0.00        Off   No             255 255 255",
  ].join("\n");

  const props = parseMa2SubFixtureListProps(listOut);
  assert.ok(props);
  assert.equal(props.panOffset, 180);
  assert.equal(props.tiltOffset, undefined);
  assert.equal(props.panDmxInvert, undefined);
  assert.equal(props.panTiltSwap, undefined);

  // Real Xmlite LLP400 3.9.61 XML uses from/to (not from_phys/to_phys)
  const ftXml = `
    <MA>
      <FixtureType index="4" name="Xmlite LLP400" mode="Extended 19ch">
        <ChannelType attribute="PAN" coarse="13" fine="14">
          <ChannelFunction from="-270" to="270" physfrom="-180" physto="180" />
        </ChannelType>
        <ChannelType attribute="TILT" coarse="15" fine="16">
          <ChannelFunction from="-135" to="135" physfrom="-90" physto="90" />
        </ChannelType>
      </FixtureType>
    </MA>
  `;
  const channels = parseMa2FixtureTypesXml(ftXml).get("#5");
  assert.ok(channels);
  assert.equal(channels.panMinDeg, -270);
  assert.equal(channels.panMaxDeg, 270);
  assert.equal(channels.tiltMinDeg, -135);
  assert.equal(channels.tiltMaxDeg, 135);

  // Real captured raw Art-Net bytes for Fixture 1001 at default (Pan -8.91, Tilt 53.95):
  // panC=209, panF=28 => raw +171.10; minus PanOffset 180 => -8.9
  const uni0 = new Uint8Array(512);
  uni0[12] = 209;
  uni0[13] = 28;
  uni0[14] = 179;
  uni0[15] = 39;
  const decoded = decodeFixtureDmx(
    { dmxUniverse: 1, dmxAddress: 1, dmxChannels: channels, ...props },
    new Map([[0, uni0]]),
    -1,
  );
  assert.ok(decoded);
  assert.equal(decoded.pan, -8.9);
  assert.equal(decoded.tilt, 54);

  // Verify DMX invert + swap handling
  const swapped = decodeFixtureDmx(
    {
      dmxUniverse: 1,
      dmxAddress: 1,
      dmxChannels: channels,
      panDmxInvert: true,
      panTiltSwap: true,
    },
    new Map([[0, uni0]]),
    -1,
  );
  assert.ok(swapped);
  assert.ok(typeof swapped.pan === "number" && swapped.pan < 0);
  assert.ok(typeof swapped.tilt === "number" && swapped.tilt > 0);
});

test("parseMa2ChannelTypesList and parseMa2ChannelFunctionRange decode encrypted library fixtures", () => {
  const sharpyList = [
    "Executing : List",
    "               No.  Attrib                                     Break  Coarse  Fine  Ultra  Default",
    "ChannelType  1 1    COLOR1 (C1)                                1      1       None  None   0.00",
    "ChannelType  3 3    DIM (Dim)                                  1      3       None  None   0.00",
    "ChannelType 10 10   PAN (Pan)                                  1      10      11    None   -0.00",
    "ChannelType 11 11   TILT (Tilt)                                1      12      13    None   0.00",
  ].join("\n");

  const parsedSharpy = parseMa2ChannelTypesList(sharpyList);
  assert.ok(parsedSharpy);
  assert.equal(parsedSharpy.channels.dim, 3);
  assert.equal(parsedSharpy.channels.pan, 10);
  assert.equal(parsedSharpy.channels.panFine, 11);
  assert.equal(parsedSharpy.channels.tilt, 12);
  assert.equal(parsedSharpy.channels.tiltFine, 13);
  assert.equal(parsedSharpy.channels.attributes?.length, 4);
  assert.deepEqual(
    parsedSharpy.channels.attributes?.map((a) => ({
      attr: a.attr,
      display: a.display,
      preset: a.preset,
    })),
    [
      { attr: "COLOR1", display: "C1", preset: "COLOR" },
      { attr: "DIM", display: "Dim", preset: "DIMMER" },
      { attr: "PAN", display: "Pan", preset: "POSITION" },
      { attr: "TILT", display: "Tilt", preset: "POSITION" },
    ],
  );
  assert.equal(parsedSharpy.panChannelNo, 10);
  assert.equal(parsedSharpy.tiltChannelNo, 11);

  // Verify live decoding populates per-attribute values (including non-Dim/Pan/Tilt)
  const uni0 = new Uint8Array(512);
  uni0[0] = 128; // COLOR1 (~50.2%)
  uni0[2] = 255; // DIM (100%)
  const decodedSharpy = decodeFixtureDmx(
    { dmxUniverse: 1, dmxAddress: 1, dmxChannels: parsedSharpy.channels },
    new Map([[0, uni0]]),
    -1,
  );
  assert.ok(decodedSharpy);
  assert.equal(decodedSharpy.attrs?.DIM, 100);
  assert.ok(typeof decodedSharpy.attrs?.COLOR1 === "number" && decodedSharpy.attrs.COLOR1 > 49 && decodedSharpy.attrs.COLOR1 < 51);

  const stormyList = [
    "Executing : List",
    "              No.  Attrib                           Break  Coarse  Fine  Ultra  Default",
    "ChannelType 1 1    COLORRGB1 (R)                    1      1       None  None   100.00",
    "ChannelType 2 2    COLORRGB2 (G)                    1      2       None  None   100.00",
    "ChannelType 3 3    COLORRGB3 (B)                    1      3       None  None   100.00",
    "ChannelType 5 5    DIM (Dim)                        1      5       None  None   0.00",
  ].join("\n");
  const parsedStormy = parseMa2ChannelTypesList(stormyList);
  assert.ok(parsedStormy);
  assert.equal(parsedStormy.channels.red, 1);
  assert.equal(parsedStormy.channels.green, 2);
  assert.equal(parsedStormy.channels.blue, 3);
  assert.equal(parsedStormy.channels.dim, 5);
  assert.equal(parsedStormy.channels.attributes?.length, 4);

  // Verify reversed Pan range (270 -> -270) is preserved accurately
  const panFnList = [
    "Executing : List",
    "                  No.  SubAttrib  Name  Wheel  From    To       FromDMX  ToDMX  FromPhys   ToPhys",
    "ChannelFunction 1 1    PAN        Pan   None   270.00  -270.00  0        65535  270.00 °  -270.00 °",
  ].join("\n");
  assert.deepEqual(parseMa2ChannelFunctionRange(panFnList), {
    from: 270,
    to: -270,
  });
});

test("decodeFixtureDmx falls back to virtual dimmer for RGB/CMY-only fixtures", () => {
  const uni0 = new Uint8Array(512);
  uni0[0] = 255; // R
  uni0[1] = 128; // G
  uni0[2] = 0; // B
  const rgbOnly = decodeFixtureDmx(
    { dmxUniverse: 1, dmxAddress: 1, dmxChannels: { red: 1, green: 2, blue: 3 } },
    new Map([[0, uni0]]),
    -1,
  );
  assert.ok(rgbOnly);
  assert.equal(rgbOnly.color, "#ff8000");
  assert.equal(rgbOnly.dim, 100);

  // When all RGB bytes are 0, virtual dimmer is 0
  const uniOff = new Uint8Array(512);
  const off = decodeFixtureDmx(
    { dmxUniverse: 1, dmxAddress: 1, dmxChannels: { red: 1, green: 2, blue: 3 } },
    new Map([[0, uniOff]]),
    -1,
  );
  assert.ok(off);
  assert.equal(off.dim, 0);

  // When physical DIM channel exists, it takes precedence over RGB max
  const uniDim = new Uint8Array(512);
  uniDim[0] = 0; // physical DIM = 0
  uniDim[1] = 255; // R
  uniDim[2] = 255; // G
  uniDim[3] = 255; // B
  const withDim = decodeFixtureDmx(
    { dmxUniverse: 1, dmxAddress: 1, dmxChannels: { dim: 1, red: 2, green: 3, blue: 4 } },
    new Map([[0, uniDim]]),
    -1,
  );
  assert.ok(withDim);
  assert.equal(withDim.dim, 0);
});

test("parseMa2AttributePresetType, ChannelFunctions, and ChannelSets match real MA2 output", () => {
  const attrListOut = [
    "Executing : List Attribute \"DIMMERCURVE\"",
    "            LibraryName  ScreenName  EncoderGrouping  Universal  IdentifiedAs     EncoderResolution  Color",
    "Attribute 2 DIMMERCURVE  Curve                        Off        Dimmer -> Curve  Normal             0 0 0",
  ].join("\n");
  assert.equal(parseMa2AttributePresetType(attrListOut), "DIMMER");
  assert.equal(parseMa2AttributeEncoderResolution(attrListOut), "normal");
  assert.equal(
    parseMa2AttributeEncoderResolution(attrListOut.replace("Normal", "Fine")),
    "fine",
  );
  assert.equal(
    parseMa2AttributeEncoderResolution(attrListOut.replace("Normal", "Ultra")),
    "ultra",
  );
  assert.equal(parseMa2AttributeEncoderResolution("no header here"), null);

  const multiAttrOut = [
    "Executing : List Attribute *",
    "            LibraryName  ScreenName  EncoderGrouping  Universal  IdentifiedAs         EncoderResolution  Color",
    "Attribute 1 PAN          Pan                          Off        Position -> Pan      Fine               0 0 0",
    "Attribute 2 TILT         Tilt                         Off        Position -> Tilt     Normal             0 0 0",
    "Attribute 3 DIMMERCURVE  Curve                        Off        Dimmer -> DimmerCurve Ultra             0 0 0",
  ].join("\n");
  assert.deepEqual(parseMa2AttributeEncoderResolutions(multiAttrOut), {
    PAN: "fine",
    TILT: "normal",
    DIMMERCURVE: "ultra",
  });

  const cfOut = [
    "Executing : List",
    "                  No.  SubAttrib    Name          Wheel          From   To      FromDMX  ToDMX",
    "ChannelFunction 1 1    COLOR1       Select        C1 - Select 1  0.00   50.00   0        127",
    "ChannelFunction 2 2    COLOR1_SPIN  Spin 1..100%  None           50.00  100.00  128      255",
  ].join("\n");
  const cfs = parseMa2ChannelFunctionsList(cfOut);
  assert.equal(cfs.length, 2);
  assert.equal(cfs[0].no, 1);
  assert.equal(cfs[0].name, "Select");

  const csOut = [
    "Executing : List",
    "              No.  Name             From   To     FromDMX  ToDMX  SlotNo",
    "ChannelSet  1 1    open             0.00   1.76   0        4      1",
    "ChannelSet  2 2    open (2)         1.76   3.33   5        8      1",
    "ChannelSet  3 3    red              3.33   4.90   9        12     2",
  ].join("\n");
  const sets = parseMa2ChannelSetsList(csOut);
  assert.equal(sets.length, 3);
  assert.deepEqual(sets[2], {
    name: "red",
    from: 3.33,
    to: 4.9,
    fromDmx: 9,
    toDmx: 12,
  });
});

test("parseMa2XmlExport extracts PresetValue map and findMatchingPresetName matches live Pan/Tilt", () => {
  const xml = [
    `<MA>`,
    `  <Preset index="0" name="DS">`,
    `    <Values><Channels>`,
    `      <PresetValue Value="-1.0799999"><Channel fixture_id="101" attribute_name="PAN" /></PresetValue>`,
    `      <PresetValue Value="48.911919"><Channel fixture_id="101" attribute_name="TILT" /></PresetValue>`,
    `    </Channels></Values>`,
    `  </Preset>`,
    `  <Preset index="1" name="UP">`,
    `    <Values><Channels>`,
    `      <PresetValue Value="-1.3499999"><Channel fixture_id="101" attribute_name="PAN" /></PresetValue>`,
    `      <PresetValue Value="101.15696"><Channel fixture_id="101" attribute_name="TILT" /></PresetValue>`,
    `    </Channels></Values>`,
    `  </Preset>`,
    `</MA>`,
  ].join("\n");
  const parsed = parseMa2XmlExport(xml);
  assert.equal(parsed.presets.length, 2);
  assert.deepEqual(parsed.presets[1].values, {
    "fixture:101": { PAN: -1.35, TILT: 101.16 },
  });

  const pool = parsed.presets.map((p) => ({
    ...p,
    occupied: true,
    mode: "Selective",
  }));

  // Exact/rounded live DMX matches UP
  assert.equal(
    findMatchingPresetName(pool, "fixture:101", { pan: -1.3, tilt: 101.2 }, "PAN"),
    "UP",
  );
  assert.equal(
    findMatchingPresetName(pool, "fixture:101", { pan: -1.3, tilt: 101.2 }, "TILT"),
    "UP",
  );
  // Leaving Tilt clears the preset name on both Pan and Tilt
  assert.equal(
    findMatchingPresetName(pool, "fixture:101", { pan: -1.3, tilt: 98.0 }, "PAN"),
    undefined,
  );
  // Other fixture without stored values does not match
  assert.equal(
    findMatchingPresetName(pool, "fixture:999", { pan: -1.3, tilt: 101.2 }, "PAN"),
    undefined,
  );
});
